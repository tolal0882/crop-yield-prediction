FROM rust:1.91-bookworm AS rust
FROM python:3.12-slim-bookworm AS wheels
COPY --from=rust /usr/local/cargo /usr/local/cargo
COPY --from=rust /usr/local/rustup /usr/local/rustup
ENV CARGO_HOME=/usr/local/cargo RUSTUP_HOME=/usr/local/rustup PATH=/usr/local/cargo/bin:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*
WORKDIR /build/rust-engine
COPY rust-engine/ ./
RUN pip install --no-cache-dir 'maturin>=1.8,<2' && maturin build --release --locked --out /wheels

FROM python:3.12-slim-bookworm
ARG RESEARCH_EXTRAS=""
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/yieldlab
COPY backend/requirements.txt backend/requirements.txt
COPY machine-learning/pyproject.toml machine-learning/pyproject.toml
COPY machine-learning/src/ machine-learning/src/
COPY --from=wheels /wheels /wheels
RUN pip install --no-cache-dir -r backend/requirements.txt "./machine-learning${RESEARCH_EXTRAS}" /wheels/*.whl && rm -rf /wheels
COPY backend/ backend/
COPY infrastructure/start-railway.sh infrastructure/start-railway.sh
RUN chmod +x infrastructure/start-railway.sh
RUN useradd -u 10001 -m yieldlab && mkdir -p data/processed && chown -R yieldlab:yieldlab data
ENV PYTHONPATH=/srv/yieldlab/backend PYTHONUNBUFFERED=1
USER yieldlab
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
