use serde::{Deserialize, Serialize};

/// Configurable heuristic weights and thresholds for fraud risk scoring.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FraudConfig {
    /// Score added when the claim amount exceeds `high_amount_threshold`.
    pub high_amount_weight: f64,
    /// Amount above which the high-amount heuristic triggers.
    pub high_amount_threshold: f64,
    /// Score added when the claim is submitted within `rapid_submission_window_secs`
    /// of the claimant's previous submission.
    pub rapid_submission_weight: f64,
    /// Window (seconds) used to detect rapid repeat submissions.
    pub rapid_submission_window_secs: i64,
    /// Score added when the claimant has more than `max_claims_per_day` claims today.
    pub claim_frequency_weight: f64,
    /// Maximum claims per day before the frequency heuristic triggers.
    pub max_claims_per_day: u32,
    /// Score added when the claim description is shorter than `min_description_len`.
    pub short_description_weight: f64,
    /// Minimum acceptable description length.
    pub min_description_len: usize,
    /// Score added when the claim has no supporting evidence attached.
    pub missing_evidence_weight: f64,
    /// Score at or above which a claim is flagged as high risk.
    pub high_risk_threshold: f64,
}

impl Default for FraudConfig {
    fn default() -> Self {
        Self {
            high_amount_weight: 30.0,
            high_amount_threshold: 10_000.0,
            rapid_submission_weight: 25.0,
            rapid_submission_window_secs: 60,
            claim_frequency_weight: 20.0,
            max_claims_per_day: 3,
            short_description_weight: 10.0,
            min_description_len: 20,
            missing_evidence_weight: 15.0,
            high_risk_threshold: 50.0,
        }
    }
}

/// Inputs used to score a claim submission.
#[derive(Debug, Clone)]
pub struct ClaimSubmissionContext {
    pub amount: f64,
    pub description: String,
    pub has_evidence: bool,
    /// Seconds since the claimant's previous submission, if any.
    pub secs_since_last_submission: Option<i64>,
    /// Number of claims the claimant has submitted today (including this one).
    pub claims_today: u32,
}

/// Result of fraud risk scoring for a claim submission.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FraudScore {
    pub score: f64,
    pub flagged: bool,
    pub reasons: Vec<String>,
}

/// Compute a fraud risk score for a claim submission using the provided config.
pub fn score_claim(ctx: &ClaimSubmissionContext, config: &FraudConfig) -> FraudScore {
    let mut score = 0.0;
    let mut reasons = Vec::new();

    if ctx.amount > config.high_amount_threshold {
        score += config.high_amount_weight;
        reasons.push(format!(
            "amount {} exceeds threshold {}",
            ctx.amount, config.high_amount_threshold
        ));
    }

    if let Some(secs) = ctx.secs_since_last_submission {
        if secs < config.rapid_submission_window_secs {
            score += config.rapid_submission_weight;
            reasons.push(format!(
                "submitted {}s after previous claim (window {}s)",
                secs, config.rapid_submission_window_secs
            ));
        }
    }

    if ctx.claims_today > config.max_claims_per_day {
        score += config.claim_frequency_weight;
        reasons.push(format!(
            "{} claims today exceeds max {}",
            ctx.claims_today, config.max_claims_per_day
        ));
    }

    if ctx.description.trim().len() < config.min_description_len {
        score += config.short_description_weight;
        reasons.push(format!(
            "description shorter than {} chars",
            config.min_description_len
        ));
    }

    if !ctx.has_evidence {
        score += config.missing_evidence_weight;
        reasons.push("no supporting evidence attached".to_string());
    }

    let flagged = score >= config.high_risk_threshold;

    FraudScore {
        score,
        flagged,
        reasons,
    }
}
