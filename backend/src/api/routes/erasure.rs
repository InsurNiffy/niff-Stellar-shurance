use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct ErasureRequest {
    pub id: Uuid,
    pub policyholder_id: Uuid,
    pub requested_by: String,
    pub reason: Option<String>,
    pub status: String,
    pub requested_at: DateTime<Utc>,
    pub processed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize)]
pub struct CreateErasureRequest {
    pub policyholder_id: Uuid,
    pub requested_by: String,
    pub reason: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ErasureResponse {
    pub request: ErasureRequest,
    pub anonymized_fields: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
}

pub fn router() -> Router<PgPool> {
    Router::new()
        .route("/erasure-requests", post(create_erasure_request))
        .route("/erasure-requests/:id", get(get_erasure_request))
        .route("/erasure-requests/:id/process", post(process_erasure_request))
}

/// Records a policyholder's right-to-erasure request. The actual deletion is
/// deferred to `process_erasure_request` so the workflow remains auditable.
async fn create_erasure_request(
    State(pool): State<PgPool>,
    Json(payload): Json<CreateErasureRequest>,
) -> impl IntoResponse {
    let result = sqlx::query_as::<_, ErasureRequest>(
        r#"
        INSERT INTO erasure_requests (id, policyholder_id, requested_by, reason, status, requested_at)
        VALUES ($1, $2, $3, $4, 'pending', NOW())
        RETURNING id, policyholder_id, requested_by, reason, status, requested_at, processed_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(payload.policyholder_id)
    .bind(payload.requested_by)
    .bind(payload.reason)
    .fetch_one(&pool)
    .await;

    match result {
        Ok(request) => (StatusCode::CREATED, Json(request)).into_response(),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("failed to create erasure request: {err}"),
            }),
        )
            .into_response(),
    }
}

async fn get_erasure_request(
    State(pool): State<PgPool>,
    Path(id): Path<Uuid>,
) -> impl IntoResponse {
    let result = sqlx::query_as::<_, ErasureRequest>(
        r#"
        SELECT id, policyholder_id, requested_by, reason, status, requested_at, processed_at
        FROM erasure_requests
        WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(&pool)
    .await;

    match result {
        Ok(Some(request)) => (StatusCode::OK, Json(request)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "erasure request not found".to_string(),
            }),
        )
            .into_response(),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("failed to load erasure request: {err}"),
            }),
        )
            .into_response(),
    }
}

/// Soft-deletes the policyholder and scrubs personally identifiable information
/// while preserving referential integrity for related claims and policies.
async fn process_erasure_request(
    State(pool): State<PgPool>,
    Path(id): Path<Uuid>,
) -> impl IntoResponse {
    let mut tx = match pool.begin().await {
        Ok(tx) => tx,
        Err(err) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    error: format!("failed to start transaction: {err}"),
                }),
            )
                .into_response();
        }
    };

    let request = match sqlx::query_as::<_, ErasureRequest>(
        r#"
        SELECT id, policyholder_id, requested_by, reason, status, requested_at, processed_at
        FROM erasure_requests
        WHERE id = $1
        FOR UPDATE
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    {
        Ok(Some(request)) => request,
        Ok(None) => {
            return (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "erasure request not found".to_string(),
                }),
            )
                .into_response();
        }
        Err(err) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    error: format!("failed to load erasure request: {err}"),
                }),
            )
                .into_response();
        }
    };

    if request.status == "completed" {
        return (StatusCode::OK, Json(request)).into_response();
    }

    // Soft-delete the policyholder record instead of hard-deleting it so that
    // related claims and policies keep valid foreign-key references.
    if let Err(err) = sqlx::query(
        r#"
        UPDATE policyholders
        SET deleted_at = NOW(),
            is_anonymized = TRUE
        WHERE id = $1
        "#,
    )
    .bind(request.policyholder_id)
    .execute(&mut *tx)
    .await
    {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("failed to soft-delete policyholder: {err}"),
            }),
        )
            .into_response();
    }

    // Anonymization pipeline: replace PII with non-identifying placeholders.
    let anonymized_fields = vec![
        "full_name".to_string(),
        "email".to_string(),
        "phone".to_string(),
        "address".to_string(),
        "date_of_birth".to_string(),
    ];

    if let Err(err) = sqlx::query(
        r#"
        UPDATE policyholders
        SET full_name = 'REDACTED',
            email = CONCAT('redacted-', id, '@anonymized.invalid'),
            phone = NULL,
            address = NULL,
            date_of_birth = NULL
        WHERE id = $1
        "#,
    )
    .bind(request.policyholder_id)
    .execute(&mut *tx)
    .await
    {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("failed to anonymize policyholder: {err}"),
            }),
        )
            .into_response();
    }

    let updated = match sqlx::query_as::<_, ErasureRequest>(
        r#"
        UPDATE erasure_requests
        SET status = 'completed', processed_at = NOW()
        WHERE id = $1
        RETURNING id, policyholder_id, requested_by, reason, status, requested_at, processed_at
        "#,
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await
    {
        Ok(request) => request,
        Err(err) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    error: format!("failed to update erasure request: {err}"),
                }),
            )
                .into_response();
        }
    };

    if let Err(err) = tx.commit().await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("failed to commit erasure transaction: {err}"),
            }),
        )
            .into_response();
    }

    (
        StatusCode::OK,
        Json(ErasureResponse {
            request: updated,
            anonymized_fields,
        }),
    )
        .into_response()
}
