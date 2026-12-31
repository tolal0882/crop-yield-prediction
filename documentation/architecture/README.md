# System architecture

React uses TanStack Query for transport and caching, Zustand for theme and workspace filters, and React Router for module navigation. Vite proxies the local browser to FastAPI. In Compose, Nginx serves the React app and proxies API traffic on the same origin.

FastAPI uses SQLAlchemy Core and frozen Alembic migrations. PostgreSQL holds operational data, sessions, model metadata and audit events. PostGIS adds an indexed WGS84 farm-location point. A lightweight SQLite path supports the same service contracts for local work. The MapLibre coordinate view can display farm markers offline on a neutral background. A geographic basemap can be added through a licensed tile source.

A separate worker leases persisted jobs from PostgreSQL with row locking. Redis provides a wake-up signal and the worker polls when Redis is unavailable. The frontend polls job status and epoch progress. Cancellation prevents worker publication and is checked between ANN epochs and before evaluation for compiled estimators. Large fits may continue computing until the next checkpoint. Jobs that exceed the lease are marked failed and can be retried. Completed jobs publish an experiment and candidate together. Joblib artifacts live on a private shared volume.

The app and notebooks import the Python package `yieldlab_ml` from `machine-learning/src`. The optional PyO3 extension replaces the Python thermal kernel and also exposes Rayon thermal and fully preprocessed linear inference batches. Model training and generic model inference use Python estimators. The Rust linear kernel is available for compatible pipelines and has no automatic model conversion.

## Database relationships

```mermaid
erDiagram
  USERS }o--|| ROLES : assigned
  USERS ||--o{ SESSIONS : authenticates
  USERS ||--o{ FARM_ACCESS : granted
  ROLES ||--o{ ROLE_PERMISSIONS : holds
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : maps
  FARMS ||--o{ FARM_ACCESS : scopes
  LOCATIONS ||--o{ FARMS : locates
  FARMS ||--o{ ZONES : contains
  ZONES ||--o{ BLOCKS : contains
  FARMS ||--o{ CYCLES : runs
  CYCLES ||--o{ BATCHES : groups
  BLOCKS ||--o{ BATCHES : planted
  CROPS ||--o{ VARIETIES : classifies
  VARIETIES ||--o{ STAGES : defines
  VARIETIES ||--o{ BATCHES : grown
  BATCHES ||--o{ OBSERVATIONS : records
  BATCHES ||--o{ QUALITY_RECORDS : reviews
  BATCHES ||--o{ SOIL : samples
  BATCHES ||--o{ WEATHER : covers
  BATCHES ||--o{ HARVESTS : yields
  FARMS ||--o{ DATASET_IMPORTS : owns
  DATASET_IMPORTS ||--o{ DATA_QUALITY_ISSUES : logs
  DATASET_IMPORTS ||--o| DATASETS : versions
  DATASETS ||--o{ JOBS : trains
  JOBS ||--o| EXPERIMENTS : yields
  EXPERIMENTS ||--o| MODELS : packages
  MODELS ||--o{ PREDICTIONS : predicts
  BATCHES ||--o{ PREDICTIONS : receives
  PREDICTIONS ||--o{ INTERVALS : estimates
  FARMS ||--o{ RECOMMENDATIONS : reviews
  FARMS ||--o{ ALERTS : tracks
  FARMS ||--o{ REPORTS : aggregates
  USERS ||--o{ AUDIT_LOGS : acts
```

Write APIs enforce farm grants and verify related records are in the same farm. Foreign keys, unique constraints and checks protect identity and units. Source rows outside the application remain immutable. Changes to batch attributes are audited, so historical analytic extracts should be dated and versioned.

## Repository layout

Alembic and the SQLAlchemy mappings live with the backend so imports and migrations share the same service package. The test suites live beside the Python, React and Rust implementations. Generated datasets, candidate models and checkpoint outputs stay in ignored data directories or the configured artifact volume. This keeps the legacy notebook and workbooks separate from versioned code.
