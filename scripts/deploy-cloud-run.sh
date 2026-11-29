#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
project="$(gcloud config get-value project 2>/dev/null)"
if [[ -z "$project" || "$project" == "(unset)" ]]; then
  echo "Select a Google Cloud project. Run gcloud config set project YOUR_PROJECT_ID and retry." >&2
  exit 1
fi
region="${OFFERTRUST_REGION:-asia-south1}"
number="$(gcloud projects describe "$project" --format='value(projectNumber)')"
bucket="offertrust-${number}-records"
runner="offertrust-runtime@${project}.iam.gserviceaccount.com"
builder="offertrust-builder@${project}.iam.gserviceaccount.com"
echo "Deploy public service offertrust in $project ($region), with private storage gs://$bucket."
echo "This uses the selected project's billing or credits. Build artifacts and storage may incur charges."
read -r -p "Type the project ID to deploy: " confirmation
[[ "$confirmation" == "$project" ]] || { echo "Cancelled."; exit 1; }
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com storage.googleapis.com iam.googleapis.com --project "$project"
for name in offertrust-runtime offertrust-builder; do
  if ! gcloud iam service-accounts describe "$name@$project.iam.gserviceaccount.com" --project "$project" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$name" --project "$project" --display-name="$name"
  fi
done
if ! gcloud storage buckets describe "gs://$bucket" --project "$project" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://$bucket" --project "$project" --location "$region" --uniform-bucket-level-access --public-access-prevention
fi
# Check ownership before granting access when reusing an existing bucket.
owner="$(gcloud storage buckets describe "gs://$bucket" --format='value(projectNumber)' --raw)"
[[ "$owner" == "$number" ]] || { echo "Bucket ownership check failed."; exit 1; }
gcloud storage buckets update "gs://$bucket" --public-access-prevention --uniform-bucket-level-access
gcloud storage buckets add-iam-policy-binding "gs://$bucket" --member="serviceAccount:$runner" --role=roles/storage.objectUser
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$builder" --role=roles/run.builder --condition=None --quiet >/dev/null
gcloud run deploy offertrust --project "$project" --region "$region" --source . \
  --service-account "$runner" --build-service-account "projects/$project/serviceAccounts/$builder" \
  --set-env-vars "OFFERTRUST_BUCKET=$bucket" --allow-unauthenticated \
  --min-instances 0 --max-instances 2 --memory 512Mi --quiet
url="$(gcloud run services describe offertrust --region "$region" --project "$project" --format='value(status.url)')"
echo "Cloud Run service: $url"
node scripts/smoke.mjs "$url"
echo "Verified deployment URL for Hack2Skill: $url"
