import copy

import numpy as np
import torch
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from torch import nn


class NeuralRegressor:
    def __init__(self, preprocessor, model, history, best_epoch, scale):
        self.preprocessor = preprocessor
        self.model = model
        self.history = history
        self.best_epoch = best_epoch
        self.scale = scale

    def predict(self, X):
        features = torch.tensor(self.preprocessor.transform(X), dtype=torch.float32)
        self.model.eval()
        with torch.no_grad():
            return self.model(features).flatten().numpy() * self.scale


def fit_ann(X, y, val_X, val_y, parameters, progress):
    torch.manual_seed(17)
    generator = torch.Generator().manual_seed(17)
    device = "mps" if parameters.get("mps", False) and torch.backends.mps.is_available() else "cpu"
    history, best_epoch, best_loss, best_state = [], 0, float("inf"), None
    prep = make_pipeline(SimpleImputer(add_indicator=True, keep_empty_features=True), StandardScaler())
    scale = max(float(np.std(y)), 1.0)
    x = torch.tensor(prep.fit_transform(X), dtype=torch.float32)
    y = torch.tensor(y / scale, dtype=torch.float32).reshape(-1, 1)
    vx = torch.tensor(prep.transform(val_X), dtype=torch.float32, device=device)
    vy = torch.tensor(val_y / scale, dtype=torch.float32, device=device).reshape(-1, 1)
    model = nn.Sequential(nn.Linear(x.shape[1], 16), nn.ReLU(), nn.Linear(16, 1)).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=parameters.get("learning_rate", .001))
    batches = torch.utils.data.DataLoader(torch.utils.data.TensorDataset(x, y),
        batch_size=parameters.get("batch_size", 16), shuffle=True, generator=generator)
    loss_fn = nn.MSELoss()
    for epoch in range(1, parameters.get("epochs", 50) + 1):
        model.train()
        total = 0.0
        for bx, by in batches:
            optimizer.zero_grad()
            loss = loss_fn(model(bx.to(device)), by.to(device))
            loss.backward()
            optimizer.step()
            total += loss.item() * len(bx)
        model.eval()
        with torch.no_grad():
            validation = loss_fn(model(vx), vy).item()
        history.append({"epoch": epoch, "training_loss": total / len(x), "validation_loss": validation})
        progress(stage="training", epoch=epoch, history=history)
        if validation < best_loss:
            best_loss, best_epoch, best_state = validation, epoch, copy.deepcopy(model.state_dict())
        if epoch - best_epoch >= parameters.get("patience", 8):
            break
    if best_state is None:
        raise ValueError("ANN validation did not produce a finite loss.")
    model.load_state_dict(best_state)
    return NeuralRegressor(prep, model.cpu(), history, best_epoch, scale)
