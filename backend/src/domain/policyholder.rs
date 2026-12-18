use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Lifecycle state of a policyholder record with respect to GDPR erasure.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErasureStatus {
    /// Record is active and contains personal data.
    Active,
    /// Soft-deleted in response to an erasure request; PII still present pending anonymization.
    SoftDeleted,
    /// PII has been scrubbed/replaced; record retained for referential integrity.
    Anonymized,
}

/// Audit entry recording each step of the erasure workflow.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErasureAuditEntry {
    pub action: String,
    pub actor: String,
    pub occurred_at: DateTime<Utc>,
    pub note: Option<String>,
}

/// A policyholder record. Related claims/policies reference this by `id`, so the
/// record is never hard-deleted; instead it is soft-deleted and then anonymized.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Policyholder {
    pub id: Uuid,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub erasure_status: ErasureStatus,
    pub erasure_requested_at: Option<DateTime<Utc>>,
    pub anonymized_at: Option<DateTime<Utc>>,
    pub audit_log: Vec<ErasureAuditEntry>,
}

impl Policyholder {
    /// Trigger the erasure workflow: soft-delete the record and record an audit entry.
    /// Returns an error if the record is already anonymized.
    pub fn request_erasure(&mut self, actor: &str) -> Result<(), String> {
        match self.erasure_status {
            ErasureStatus::Anonymized => {
                return Err("policyholder is already anonymized".to_string())
            }
            ErasureStatus::SoftDeleted => {
                // Idempotent: re-requesting erasure keeps the original timestamp.
                self.audit_log.push(ErasureAuditEntry {
                    action: "erasure_requested".to_string(),
                    actor: actor.to_string(),
                    occurred_at: Utc::now(),
                    note: Some("duplicate erasure request ignored".to_string()),
                });
                return Ok(());
            }
            ErasureStatus::Active => {}
        }

        let now = Utc::now();
        self.erasure_status = ErasureStatus::SoftDeleted;
        self.erasure_requested_at = Some(now);
        self.audit_log.push(ErasureAuditEntry {
            action: "soft_deleted".to_string(),
            actor: actor.to_string(),
            occurred_at: now,
            note: None,
        });
        Ok(())
    }

    /// Anonymize PII after soft-delete. The record id is preserved so related
    /// claims/policies keep referential integrity.
    pub fn anonymize(&mut self, actor: &str) -> Result<(), String> {
        if self.erasure_status != ErasureStatus::SoftDeleted {
            return Err("policyholder must be soft-deleted before anonymization".to_string());
        }

        let now = Utc::now();
        self.full_name = "REDACTED".to_string();
        self.email = format!("redacted-{}@anonymized.invalid", self.id);
        self.phone = None;
        self.address = None;
        self.erasure_status = ErasureStatus::Anonymized;
        self.anonymized_at = Some(now);
        self.audit_log.push(ErasureAuditEntry {
            action: "anonymized".to_string(),
            actor: actor.to_string(),
            occurred_at: now,
            note: None,
        });
        Ok(())
    }

    /// Convenience: run the full erasure pipeline (soft-delete then anonymize).
    pub fn execute_erasure(&mut self, actor: &str) -> Result<(), String> {
        self.request_erasure(actor)?;
        self.anonymize(actor)
    }
}
