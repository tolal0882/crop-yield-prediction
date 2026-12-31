pub fn temperatures(low: f64, high: f64) -> Result<(), &'static str> {
    if !low.is_finite() || !high.is_finite() || low > high {
        return Err("Invalid temperature range");
    }
    Ok(())
}
