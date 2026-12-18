//! GDPR right-to-erasure workflow.
//!
//! Implements a soft-delete + anonymization pipeline for policyholder records
//! triggered by erasure requests. Records are never hard-deleted so that
//! related claims/policies keep referential integrity; instead personally
//! identifiable information (PII) is scrubbed and the erasure is recorded in
//! an audit trail.

use std::collections::HashMap;
use std::fmt;

/// Identifier of a policyholder record.
pub type PolicyholderId = String;

/// Status of an erasure request as it moves through the workflow.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ErasureStatus {
    /// Request received, awaiting processing.
    Requested,
    /// Record has been soft-deleted (hidden from normal reads).
    SoftDeleted,
    /// PII has been scrubbed/replaced.
    Anonymized,
    /// Workflow completed end-to-end.
    Completed,
}

/// A policyholder record as stored by the application.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Policyholder {
    pub id: PolicyholderId,
    pub full_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub national_id: Option<String>,
    /// Soft-delete marker; `true` once an erasure request has been processed.
    pub deleted: bool,
    /// Timestamp (RFC 3339) at which the record was soft-deleted.
    pub deleted_at: Option<String>,
}

/// A single entry in the erasure audit trail.
#[derive(Debug, Clone, PartialEq, Eq)]
struct AuditEntry {
    policyholder_id: PolicyholderId,
    status: ErasureStatus,
    timestamp: String,
    detail: String,
}

/// Errors that can occur while processing an erasure request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ErasureError {
    /// No policyholder exists for the given id.
    NotFound(PolicyholderId),
    /// The erasure request has already been completed for this policyholder.
    AlreadyErased(PolicyholderId),
}

impl fmt::Display for ErasureError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ErasureError::NotFound(id) => write!(f, "policyholder not found: {id}"),
            ErasureError::AlreadyErased(id) => {
                write!(f, "erasure already completed for policyholder: {id}")
            }
        }
    }
}

impl std::error::Error for ErasureError {}

/// Placeholder used to replace scrubbed PII.
const REDACTED: &str = "[REDACTED]";

/// In-memory store backing the erasure workflow.
///
/// In production this would be backed by the database; the workflow logic
/// (soft-delete, anonymization, audit) is kept here so it can be reused by
/// any persistence layer.
#[derive(Debug, Default)]
pub struct ErasureService {
    policyholders: HashMap<PolicyholderId, Policyholder>,
    audit: Vec<AuditEntry>,
}

impl ErasureService {
    pub fn new() -> Self {
        Self::default()
    }

    /// Register a policyholder record so it can be erased later.
    pub fn insert(&mut self, policyholder: Policyholder) {
        self.policyholders
            .insert(policyholder.id.clone(), policyholder);
    }

    /// Look up a policyholder, returning `None` if it has been soft-deleted.
    pub fn get(&self, id: &str) -> Option<&Policyholder> {
        self.policyholders
            .get(id)
            .filter(|p| !p.deleted)
    }

    /// Return the full audit trail of erasure activity.
    pub fn audit_trail(&self) -> &[AuditEntry] {
        &self.audit
    }

    /// Process a policyholder erasure request.
    ///
    /// Runs the full pipeline: soft-delete, then anonymize PII, recording each
    /// step in the audit trail. Related claims/policies are left untouched so
    /// referential integrity is preserved.
    pub fn request_erasure(
        &mut self,
        id: &str,
        timestamp: &str,
    ) -> Result<ErasureStatus, ErasureError> {
        let record = self
            .policyholders
            .get_mut(id)
            .ok_or_else(|| ErasureError::NotFound(id.to_string()))?;

        if record.deleted && record.deleted_at.is_some() && record.full_name == REDACTED {
            return Err(ErasureError::AlreadyErased(id.to_string()));
        }

        self.record_audit(id, ErasureStatus::Requested, timestamp, "erasure requested");

        // Step 1: soft-delete the record.
        self.soft_delete(id, timestamp);

        // Step 2: anonymize personally identifiable information.
        self.anonymize(id, timestamp);

        self.record_audit(id, ErasureStatus::Completed, timestamp, "erasure completed");
        Ok(ErasureStatus::Completed)
    }

    /// Mark a policyholder record as soft-deleted without removing it.
    fn soft_delete(&mut self, id: &str, timestamp: &str) {
        if let Some(record) = self.policyholders.get_mut(id) {
            record.deleted = true;
            record.deleted_at = Some(timestamp.to_string());
        }
        self.record_audit(id, ErasureStatus::SoftDeleted, timestamp, "record soft-deleted");
    }

    /// Scrub or replace PII on a soft-deleted policyholder record.
    fn anonymize(&mut self, id: &str, timestamp: &str) {
        if let Some(record) = self.policyholders.get_mut(id) {
            record.full_name = REDACTED.to_string();
            record.email = REDACTED.to_string();
            record.phone = record.phone.as_ref().map(|_| REDACTED.to_string());
            record.address = record.address.as_ref().map(|_| REDACTED.to_string());
            record.national_id = record.national_id.as_ref().map(|_| REDACTED.to_string());
        }
        self.record_audit(id, ErasureStatus::Anonymized, timestamp, "PII anonymized");
    }

    fn record_audit(
        &mut self,
        id: &str,
        status: ErasureStatus,
        timestamp: &str,
        detail: &str,
    ) {
        self.audit.push(AuditEntry {
            policyholder_id: id.to_string(),
            status,
            timestamp: timestamp.to_string(),
            detail: detail.to_string(),
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Policyholder {
        Policyholder {
            id: "ph-1".to_string(),
            full_name: "Jane Doe".to_string(),
            email: "jane@example.com".to_string(),
            phone: Some("555-0100".to_string()),
            address: Some("1 Main St".to_string()),
            national_id: Some("ID-123".to_string()),
            deleted: false,
            deleted_at: None,
        }
    }

    #[test]
    fn erasure_soft_deletes_and_anonymizes() {
        let mut svc = ErasureService::new();
        svc.insert(sample());

        let status = svc.request_erasure("ph-1", "2024-01-01T00:00:00Z").unwrap();
        assert_eq!(status, ErasureStatus::Completed);

        // Hidden from normal reads but still present for referential integrity.
        assert!(svc.get("ph-1").is_none());
        let stored = svc.policyholders.get("ph-1").unwrap();
        assert!(stored.deleted);
        assert_eq!(stored.deleted_at.as_deref(), Some("2024-01-01T00:00:00Z"));
        assert_eq!(stored.full_name, REDACTED);
        assert_eq!(stored.email, REDACTED);
        assert_eq!(stored.phone.as_deref(), Some(REDACTED));
        assert_eq!(stored.address.as_deref(), Some(REDACTED));
        assert_eq!(stored.national_id.as_deref(), Some(REDACTED));

        // Audit trail records each stage.
        let statuses: Vec<_> = svc.audit_trail().iter().map(|e| e.status.clone()).collect();
        assert_eq!(
            statuses,
            vec![
                ErasureStatus::Requested,
                ErasureStatus::SoftDeleted,
                ErasureStatus::Anonymized,
                ErasureStatus::Completed,
            ]
        );
    }

    #[test]
    fn erasure_unknown_policyholder_errors() {
        let mut svc = ErasureService::new();
        let err = svc.request_erasure("missing", "2024-01-01T00:00:00Z").unwrap_err();
        assert_eq!(err, ErasureError::NotFound("missing".to_string()));
    }

    #[test]
    fn erasure_is_idempotent_guarded() {
        let mut svc = ErasureService::new();
        svc.insert(sample());
        svc.request_erasure("ph-1", "2024-01-01T00:00:00Z").unwrap();
        let err = svc.request_erasure("ph-1", "2024-01-02T00:00:00Z").unwrap_err();
        assert_eq!(err, ErasureError::AlreadyErased("ph-1".to_string()));
    }
}
