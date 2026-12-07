# The server half of the GitHub sign-in: trades the code GitHub hands back
# for a token, which takes the OAuth app's client secret. The code lives in
# functions/github-oauth; build it with `bun run build:oauth` before planning,
# the archive below zips its output.

data "archive_file" "github_oauth" {
  type        = "zip"
  source_dir  = "${path.module}/../../functions/github-oauth/dist"
  output_path = "${path.module}/.build/github-oauth.zip"
}

resource "scaleway_function_namespace" "cecile" {
  name        = "cecile"
  description = "Server-side helpers for cecile.t4sty.it"
  region      = var.region
}

resource "scaleway_function" "github_oauth" {
  namespace_id = scaleway_function_namespace.cecile.id
  region       = var.region
  name         = "github-oauth"
  description  = "Trades a GitHub OAuth code for a token"

  runtime = "node22"
  # dist/handler.js, its `handle` export
  handler = "handler.handle"
  privacy = "public"
  # plain HTTP is redirected: the token only travels over HTTPS
  http_option = "redirected"

  # one sign-in now and then: scaled to zero between them
  min_scale    = 0
  max_scale    = 2
  memory_limit = 128
  timeout      = 10

  zip_file = data.archive_file.github_oauth.output_path
  zip_hash = data.archive_file.github_oauth.output_sha256
  deploy   = true

  environment_variables = {
    GITHUB_CLIENT_ID = var.github_client_id
    ALLOWED_ORIGINS  = var.allowed_origins
  }

  secret_environment_variables = {
    GITHUB_CLIENT_SECRET = var.github_client_secret
  }
}
