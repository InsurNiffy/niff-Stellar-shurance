use axum::body::Body;
use axum::http::{Request, StatusCode};
use tower::ServiceExt;

use crate::claims::validation::validate_claim_amount;

#[test]
fn rejects_negative_claim_amount() {
    let result = validate_claim_amount(-1.0);
    assert!(result.is_err(), "negative claim amounts must be rejected");
}

#[test]
fn rejects_large_negative_claim_amount() {
    let result = validate_claim_amount(-1000.50);
    assert!(result.is_err(), "negative claim amounts must be rejected");
}

#[test]
fn accepts_zero_claim_amount() {
    let result = validate_claim_amount(0.0);
    assert!(result.is_ok(), "zero claim amount should remain valid");
}

#[test]
fn accepts_positive_claim_amount() {
    let result = validate_claim_amount(42.75);
    assert!(result.is_ok(), "positive claim amount should remain valid");
}

#[tokio::test]
async fn claim_submission_endpoint_rejects_negative_amount() {
    let app = crate::build_app();

    let payload = serde_json::json!({
        "amount": -25.0,
        "description": "invalid negative claim"
    });

    let request = Request::builder()
        .method("POST")
        .uri("/api/claims")
        .header("content-type", "application/json")
        .body(Body::from(payload.to_string()))
        .expect("request should build");

    let response = app
        .oneshot(request)
        .await
        .expect("request should complete");

    assert_eq!(
        response.status(),
        StatusCode::BAD_REQUEST,
        "server must reject negative claim amounts with 400 Bad Request"
    );
}
