# WWHS Project - Claude Instructions

---

## ⛔️ CRITICAL DEPLOYMENT RULE ⛔️

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                                                                              ║
║   🚨🚨🚨  ALL DEPLOYMENTS MUST GO TO TEST, NEVER TO PRODUCTION  🚨🚨🚨      ║
║                                                                              ║
║   This is LAW. No exceptions unless the user EXPLICITLY says "deploy to     ║
║   production" or "deploy to prod".                                          ║
║                                                                              ║
║   ✅ ALWAYS USE:  firebase deploy --only hosting:test                       ║
║   ❌ NEVER USE:   firebase deploy --only hosting:production                 ║
║                                                                              ║
║   Test URL:  https://wwhs-test.web.app                                       ║
║   Prod URL:  https://hagin-480221.web.app  (DO NOT DEPLOY HERE)             ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
```

---

## Project Overview
WWHS (What Would Hagin Say) is a semantic search application for Kenneth Hagin's teachings.
- **Frontend**: React + Vite, deployed to Firebase Hosting
- **Backend**: FastAPI, deployed to Google Cloud Run
- **LLM**: Gemini 2.5 Flash Lite for query rewriting and answer synthesis

## Deployment Commands

### Backend Deployment (Cloud Run)
**IMPORTANT**:
- Always use the service account `wwhs-backend@hagin-480221.iam.gserviceaccount.com` for deployment!
- The service account key is at: `/Users/gabrielreginatto/Desktop/Code/Hagin/wwhs/backend/wwhs-backend-key.json`
- BOTH secrets (`gemini-api-key` AND `gcs-sa-key`) must be included!

```bash
cd /Users/gabrielreginatto/Desktop/Code/Hagin/wwhs/backend && gcloud run deploy wwhs-backend \
  --source . \
  --region us-central1 \
  --platform managed \
  --allow-unauthenticated \
  --memory 2Gi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 3 \
  --concurrency 80 \
  --timeout 60 \
  --service-account wwhs-backend@hagin-480221.iam.gserviceaccount.com \
  --set-env-vars "GCS_BUCKET_NAME=hagin-audio-archive" \
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,GCS_SA_KEY=gcs-sa-key:latest" \
  --project=hagin-480221
```

### Frontend Deployment (Firebase)
**IMPORTANT**: Only deploy to the TEST site, NOT production!

```bash
# Deploy to TEST site only (wwhs-test.web.app)
cd /Users/gabrielreginatto/Desktop/Code/Hagin/wwhs/frontend && npm run build && firebase deploy --only hosting:test --project hagin-480221
```

To deploy to production (only when explicitly requested by user):
```bash
cd /Users/gabrielreginatto/Desktop/Code/Hagin/wwhs/frontend && npm run build && firebase deploy --only hosting:production --project hagin-480221
```

## Key Secrets (in GCP Secret Manager)
- `gemini-api-key`: Gemini API key for embeddings and LLM
- `gcs-sa-key`: Service account JSON for GCS signed URLs (content of wwhs-backend-key.json)

The service account `wwhs-backend@hagin-480221.iam.gserviceaccount.com` must have Secret Accessor role on both secrets.

## API Endpoints
- Production: https://wwhs-backend-420748690524.us-central1.run.app
- Frontend: https://hagin-480221.web.app

## Common Issues
1. **Signed URL failures**: Make sure `GCS_SA_KEY` secret is included in deployment
2. **Missing service account**: Always include `--service-account` flag
3. **Model names**: Use `gemini-2.5-flash-lite` for answer synthesis (NOT gemini-2.0-flash)
4. **Secret access denied**: Grant Secret Accessor role to service account:
   ```bash
   gcloud secrets add-iam-policy-binding SECRET_NAME \
     --member="serviceAccount:wwhs-backend@hagin-480221.iam.gserviceaccount.com" \
     --role="roles/secretmanager.secretAccessor" \
     --project=hagin-480221
   ```
