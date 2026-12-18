use crate::claims::ClaimSubmission;

/// Validates a claim submission before it is persisted.
///
/// Returns `Err` with a human-readable message when the submission is invalid.
pub fn validate_claim(claim: &ClaimSubmission) -> Result<(), String> {
    if claim.amount < 0 {
        return Err("Claim amount must not be negative".to_string());
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn claim_with_amount(amount: i64) -> ClaimSubmission {
        ClaimSubmission {
            amount,
            ..Default::default()
        }
    }

    #[test]
    fn rejects_negative_amount() {
        let result = validate_claim(&claim_with_amount(-1));
        assert!(result.is_err());
    }

    #[test]
    fn accepts_zero_and_positive_amounts() {
        assert!(validate_claim(&claim_with_amount(0)).is_ok());
        assert!(validate_claim(&claim_with_amount(100)).is_ok());
    }
}
