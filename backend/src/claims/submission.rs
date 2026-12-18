use serde::{Deserialize, Serialize};

/// Configurable heuristic weights and thresholds for fraud risk scoring.
/// Loaded from configuration so operators can tune scoring without code changes.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FraudScoringConfig {
    /// Score added when the claim amount exceeds `high_amount_threshold`.
    pub high_amount_weight: f64,
    /// Claim amount above which the high-amount heuristic triggers.
    pub high_amount_threshold: f64,
    /// Score added when the claimant has prior flagged claims.
    pub prior_flags_weight: f64,
    /// Score added when the claim is submitted within `rapid_resubmit_window_secs`
    /// of a previous submission by the same claimant.
    pub rapid_resubmit_weight: f64,
    /// Window (seconds) used by the rapid-resubmit heuristic.
    pub rapid_resubmit_window_secs: i64,
    /// Score added when the claim description is suspiciously short.
    pub short_description_weight: f64,
    /// Minimum description length before the short-description heuristic triggers.
    pub min_description_len: usize,
    /// Score added when the incident date is in the future.
    pub future_incident_weight: f64,
    /// Claims scoring at or above this threshold are flagged as high risk.
    pub high_risk_threshold: f64,
}

impl Default for FraudScoringConfig {
    fn default() -> Self {
        Self {
            high_amount_weight: 30.0,
            high_amount_threshold: 10_000.0,
            prior_flags_weight: 25.0,
            rapid_resubmit_weight: 20.0,
            rapid_resubmit_window_secs: 300,
            short_description_weight: 10.0,
            min_description_len: 20,
            future_incident_weight: 15.0,
            high_risk_threshold: 50.0,
        }
    }
}

/// Inputs required to score a claim submission.
#[derive(Debug, Clone)]
pub struct ClaimScoringInput {
    pub amount: f64,
    pub description: String,
    pub prior_flagged_claims: u32,
    pub seconds_since_last_submission: Option<i64>,
    pub incident_date_in_future: bool,
}

/// Result of fraud risk scoring for a claim submission.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FraudScore {
    pub score: f64,
    pub flagged: bool,
    pub reasons: Vec<String>,
}

/// Compute a fraud risk score for a claim submission using the configured heuristics.
pub fn score_claim(input: &ClaimScoringInput, config: &FraudScoringConfig) -> FraudScore {
    let mut score = 0.0;
    let mut reasons = Vec::new();

    if input.amount > config.high_amount_threshold {
        score += config.high_amount_weight;
        reasons.push(format!(
            "amount {:.2} exceeds threshold {:.2}",
            input.amount, config.high_amount_threshold
        ));
    }

    if input.prior_flagged_claims > 0 {
        score += config.prior_flags_weight;
        reasons.push(format!(
            "claimant has {} prior flagged claim(s)",
            input.prior_flagged_claims
        ));
    }

    if let Some(elapsed) = input.seconds_since_last_submission {
        if elapsed >= 0 && elapsed < config.rapid_resubmit_window_secs {
            score += config.rapid_resubmit_weight;
            reasons.push(format!(
                "resubmitted {}s after previous submission",
                elapsed
            ));
        }
    }

    if input.description.trim().len() < config.min_description_len {
        score += config.short_description_weight;
        reasons.push("description is unusually short".to_string());
    }

    if input.incident_date_in_future {
        score += config.future_incident_weight;
        reasons.push("incident date is in the future".to_string());
    }

    let flagged = score >= config.high_risk_threshold;
    FraudScore {
        score,
        flagged,
        reasons,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn low_risk_claim_is_not_flagged() {
        let config = FraudScoringConfig::default();
        let input = ClaimScoringInput {
            amount: 500.0,
            description: "A sufficiently detailed description of the incident.".to_string(),
            prior_flagged_claims: 0,
            seconds_since_last_submission: Some(3600),
            incident_date_in_future: false,
        };
        let result = score_claim(&input, &config);
        assert_eq!(result.score, 0.0);
        assert!(!result.flagged);
    }

    #[test]
    fn high_risk_claim_is_flagged() {
        let config = FraudScoringConfig::default();
        let input = ClaimScoringInput {
            amount: 50_000.0,
            description: "short".to_string(),
            prior_flagged_claims: 1,
            seconds_since_last_submission: Some(10),
            incident_date_in_future: true,
        };
        let result = score_claim(&input, &config);
        assert!(result.flagged);
        assert!(result.score >= config.high_risk_threshold);
        assert!(!result.reasons.is_empty());
    }
}
