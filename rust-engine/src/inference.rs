use rayon::prelude::*;

pub fn linear_batch(
    rows: &[Vec<f64>],
    coefficients: &[f64],
    intercept: f64,
) -> Result<Vec<f64>, &'static str> {
    if !intercept.is_finite()
        || coefficients
            .iter()
            .any(|coefficient| !coefficient.is_finite())
    {
        return Err("Invalid linear model");
    }
    rows.par_iter()
        .map(|row| {
            if row.len() != coefficients.len() || row.iter().any(|value| !value.is_finite()) {
                return Err("Invalid feature vector");
            }
            let estimate = row
                .iter()
                .zip(coefficients)
                .fold(intercept, |sum, (value, coefficient)| {
                    sum + value * coefficient
                });
            if !estimate.is_finite() {
                return Err("Prediction overflow");
            }
            Ok(estimate.max(0.0))
        })
        .collect()
}
