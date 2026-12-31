pub mod data_processing;
pub mod inference;
pub mod thermal_time;
pub mod validation;

#[cfg(feature = "python")]
mod python {
    use super::{data_processing, inference, thermal_time};
    use pyo3::{exceptions::PyValueError, prelude::*};

    #[pyfunction]
    fn thermal_series(
        py: Python<'_>,
        lows: Vec<f64>,
        highs: Vec<f64>,
        base: f64,
    ) -> PyResult<thermal_time::ThermalSeries> {
        py.allow_threads(move || thermal_time::thermal_series(&lows, &highs, base))
            .map_err(PyValueError::new_err)
    }

    #[pyfunction]
    fn thermal_batch(
        py: Python<'_>,
        blocks: Vec<(Vec<f64>, Vec<f64>)>,
        base: f64,
    ) -> PyResult<Vec<thermal_time::ThermalSeries>> {
        py.allow_threads(move || data_processing::thermal_batch(&blocks, base))
            .map_err(PyValueError::new_err)
    }

    #[pyfunction]
    fn linear_batch(
        py: Python<'_>,
        rows: Vec<Vec<f64>>,
        coefficients: Vec<f64>,
        intercept: f64,
    ) -> PyResult<Vec<f64>> {
        py.allow_threads(move || inference::linear_batch(&rows, &coefficients, intercept))
            .map_err(PyValueError::new_err)
    }

    #[pymodule]
    fn yieldlab_rust(module: &Bound<'_, PyModule>) -> PyResult<()> {
        module.add_function(wrap_pyfunction!(thermal_series, module)?)?;
        module.add_function(wrap_pyfunction!(thermal_batch, module)?)?;
        module.add_function(wrap_pyfunction!(linear_batch, module)?)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{
        data_processing::thermal_batch, inference::linear_batch, thermal_time::thermal_series,
    };

    #[test]
    fn clamps_daily_degrees_and_accumulates() {
        assert_eq!(
            thermal_series(&[5., 16., 22.], &[11., 24., 30.], 10.).unwrap(),
            (vec![0., 10., 16.], vec![0., 10., 26.])
        );
    }

    #[test]
    fn rejects_invalid_input() {
        assert!(thermal_series(&[15.], &[10.], 10.).is_err());
        assert!(thermal_series(&[], &[], f64::NAN).is_err());
        assert!(thermal_series(&[12.], &[], 10.).is_err());
        assert!(linear_batch(&[vec![1.]], &[1., 2.], 0.).is_err());
    }

    #[test]
    fn batch_order_and_linear_inference() {
        assert_eq!(
            thermal_batch(&[(vec![20.], vec![30.]), (vec![8.], vec![16.])], 10.).unwrap(),
            vec![(vec![15.], vec![15.]), (vec![2.], vec![2.])]
        );
        assert_eq!(
            linear_batch(&[vec![3., 5.], vec![1., 4.]], &[2., -1.], 1.).unwrap(),
            vec![2., 0.]
        );
    }
}
