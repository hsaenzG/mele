FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY mele_api ./mele_api
COPY fixtures ./fixtures

ENV MELE_DATA_DIR=/data
ENV PORT=8000

EXPOSE 8000

CMD ["uvicorn", "mele_api.main:app", "--host", "0.0.0.0", "--port", "8000"]
