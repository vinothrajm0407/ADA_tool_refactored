# Build React app
FROM node:20-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js tailwind.config.js postcss.config.js ./
COPY public ./public
COPY src ./src
# Hosted: hide the controls that open a browser window on the server's screen
ENV VITE_HOSTED=true
RUN npm run build

# Python app + Playwright (Chromium for ADA check)
FROM mcr.microsoft.com/playwright/python:v1.50.0-noble
WORKDIR /app

# SQL Server ODBC driver (Azure SQL), git (Auto Fix clones repos), node/npm (Auto Fix builds them)
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates git \
 && curl -fsSL -o /tmp/ms.deb https://packages.microsoft.com/config/ubuntu/24.04/packages-microsoft-prod.deb \
 && dpkg -i /tmp/ms.deb && rm /tmp/ms.deb \
 && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
 && apt-get update && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 unixodbc nodejs \
 && rm -rf /var/lib/apt/lists/*

# Python deps; Playwright pinned to the browsers this image ships
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt "playwright==1.50.0"

# App code and built UI
COPY app.py gunicorn.conf.py config.py ./
COPY services ./services
COPY backend ./backend
COPY scripts ./scripts
COPY --from=frontend /app/dist ./dist

# Create output dir (writable at runtime)
RUN mkdir -p output

# Flask app is served by Gunicorn (production WSGI server). app:app = module app, Flask instance app
ENV PORT=8000 APP_ENV=production
EXPOSE 8000
CMD gunicorn --bind 0.0.0.0:${PORT} --config gunicorn.conf.py app:app
