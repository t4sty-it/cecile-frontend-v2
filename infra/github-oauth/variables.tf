variable "github_client_id" {
  description = "Client ID of the production GitHub OAuth app (callback https://cecile.t4sty.it/oauth/github). Not secret: the built site carries it too, as VITE_GITHUB_CLIENT_ID."
  type        = string
}

variable "github_client_secret" {
  description = "Client secret of that OAuth app. Stored as a secret env var of the function; also ends up in terraform.tfstate, which is gitignored."
  type        = string
  sensitive   = true
}

variable "allowed_origins" {
  description = "Comma-separated origins allowed to call the function (CORS, and the token is only handed to them)."
  type        = string
  default     = "https://cecile.t4sty.it"
}

variable "region" {
  description = "Region of the function namespace."
  type        = string
  default     = "fr-par"
}
