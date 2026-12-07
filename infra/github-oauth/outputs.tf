output "token_url" {
  description = "The function's endpoint: the build's VITE_GITHUB_TOKEN_URL (see env/.env.production)."
  value       = "https://${scaleway_function.github_oauth.domain_name}"
}
