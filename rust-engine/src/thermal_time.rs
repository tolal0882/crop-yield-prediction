use crate::validation::temperatures;

pub type ThermalSeries = (Vec<f64>, Vec<f64>);

pub fn thermal_series(
    lows: &[f64],
    highs: &[f64],
    base: f64,
) -> Result<ThermalSeries, &'static str> {
    if lows.len() != highs.len() || !base.is_finite() {
        return Err("Temperature lengths and finite base required");
    }
    let mut daily = Vec::with_capacity(lows.len());
    let mut accumulated = Vec::with_capacity(lows.len());
    let mut total = 0.0;
    for (&low, &high) in lows.iter().zip(highs) {
        temperatures(low, high)?;
        let gdd = (low / 2.0 + high / 2.0 - base).max(0.0);
        total += gdd;
        if !total.is_finite() {
            return Err("Thermal accumulation overflow");
        }
        daily.push(gdd);
        accumulated.push(total);
    }
    Ok((daily, accumulated))
}
