use rayon::prelude::*;

use crate::thermal_time::{thermal_series, ThermalSeries};

pub fn thermal_batch(
    blocks: &[(Vec<f64>, Vec<f64>)],
    base: f64,
) -> Result<Vec<ThermalSeries>, &'static str> {
    if !base.is_finite() {
        return Err("Finite base temperature required");
    }
    blocks
        .par_iter()
        .map(|(lows, highs)| thermal_series(lows, highs, base))
        .collect()
}
