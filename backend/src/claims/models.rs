use serde::{Deserialize, Serialize};
use validator::{Validate, ValidationError};

#[derive(Debug, Clone, Serialize, Deserialize, Validate)]
pub struct ClaimSubmission {
    #[validate(length(min = 1, max = 200))]
    pub title: String,
    #[validate(custom(function = "validate_non_negative_amount"))]
    pub amount: f64,
    #[validate(length(max = 2000))]
    pub description: Option<String>,
}

fn validate_non_negative_amount(amount: &f64) -> Result<(), ValidationError> {
    if !amount.is_finite() || *amount < 0.0 {
        let mut err = ValidationError::new("invalid_amount");
        err.message = Some("Claim amount must be a non-negative number".into());
        return Err(err);
    }
    Ok(())
}

impl ClaimSubmission {
    pub fn validate_amount(&self) -> Result<(), String> {
        if !self.amount.is_finite() || self.amount < 0.0 {
            return Err("Claim amount must be a non-negative number".to_string());
        }
        Ok(())
    }
}
