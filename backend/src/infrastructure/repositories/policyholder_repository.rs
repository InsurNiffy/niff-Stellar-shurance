use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

/// Result of a GDPR right-to-erasure request.
#[derive(Debug, Clone)]
pub struct ErasureOutcome {
    pub policyholder_id: Uuid,
    pub erased_at: DateTime<Utc>,
    pub anonymized: bool,
}

/// Repository for policyholder records, including the GDPR right-to-erasure
/// soft-delete + anonymization pipeline.
#[derive(Clone)]
pub struct PolicyholderRepository {
    pool: PgPool,
}

#[derive(Debug, FromRow)]
struct PolicyholderRow {
    id: Uuid,
    erased_at: Option<DateTime<Utc>>,
}

impl PolicyholderRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Soft-deletes a policyholder in response to an erasure request.
    ///
    /// The row is retained (never hard-deleted) so that related claims and
    /// policies keep their referential integrity. The erasure timestamp is
    /// recorded for auditability.
    pub async fn soft_delete_for_erasure(
        &self,
        policyholder_id: Uuid,
    ) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
        let row: Option<PolicyholderRow> = sqlx::query_as(
            r#"
            UPDATE policyholders
            SET erased_at = COALESCE(erased_at, NOW()),
                updated_at = NOW()
            WHERE id = $1
            RETURNING id, erased_at
            "#,
        )
        .bind(policyholder_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.and_then(|r| r.erased_at))
    }

    /// Anonymizes personally identifiable information for a policyholder that
    /// has already been soft-deleted. PII columns are scrubbed/replaced with
    /// non-identifying placeholders while the record id is preserved.
    pub async fn anonymize_policyholder(
        &self,
        policyholder_id: Uuid,
    ) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE policyholders
            SET first_name = 'REDACTED',
                last_name = 'REDACTED',
                email = NULL,
                phone = NULL,
                address_line1 = NULL,
                address_line2 = NULL,
                city = NULL,
                postal_code = NULL,
                date_of_birth = NULL,
                anonymized_at = COALESCE(anonymized_at, NOW()),
                updated_at = NOW()
            WHERE id = $1
              AND erased_at IS NOT NULL
            "#,
        )
        .bind(policyholder_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    /// Runs the full right-to-erasure workflow: soft-delete followed by
    /// anonymization. Returns `None` if the policyholder does not exist.
    pub async fn process_erasure_request(
        &self,
        policyholder_id: Uuid,
    ) -> Result<Option<ErasureOutcome>, sqlx::Error> {
        let erased_at = match self.soft_delete_for_erasure(policyholder_id).await? {
            Some(ts) => ts,
            None => return Ok(None),
        };

        let anonymized = self.anonymize_policyholder(policyholder_id).await?;

        Ok(Some(ErasureOutcome {
            policyholder_id,
            erased_at,
            anonymized,
        }))
    }
}
