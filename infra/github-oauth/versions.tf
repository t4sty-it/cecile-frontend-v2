terraform {
  required_version = ">= 1.5"

  required_providers {
    scaleway = {
      source  = "scaleway/scaleway"
      version = ">= 2.71.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = ">= 2.4.0"
    }
  }
}

# Auth and defaults come from the standard Scaleway env vars, as in
# infra/edge-services: SCW_ACCESS_KEY, SCW_SECRET_KEY,
# SCW_DEFAULT_PROJECT_ID, SCW_DEFAULT_REGION (the API key needs Serverless
# Functions permissions).
provider "scaleway" {}
