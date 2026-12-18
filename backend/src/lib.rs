use axum::{
    http::{header, HeaderValue, Request},
    middleware::{self, Next},
    response::Response,
    routing::get,
    Router,
};
use tower_http::compression::{
    predicate::{CompressionPredicate, NotForContentType, SizeAbove},
    CompressionLayer, CompressionPredicate as _,
};

async fn health() -> &'static str {
    "ok"
}

/// Predicate that enables Brotli compression for JSON API responses.
struct JsonApiPredicate;

impl CompressionPredicate for JsonApiPredicate {
    fn should_compress<B>(&self, response: &axum::http::Response<B>) -> bool {
        let content_type = response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        content_type.starts_with("application/json")
            || content_type.starts_with("application/problem+json")
    }
}

pub fn app() -> Router {
    Router::new()
        .route("/health", get(health))
        .layer(
            CompressionLayer::new()
                .br(true)
                .gzip(false)
                .deflate(false)
                .zstd(false)
                .compress_when(JsonApiPredicate),
        )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_predicate_matches_json_content_type() {
        let mut response = Response::new(());
        response.headers_mut().insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static("application/json; charset=utf-8"),
        );
        assert!(JsonApiPredicate.should_compress(&response));
    }

    #[test]
    fn json_predicate_ignores_non_json_content_type() {
        let response = Response::new(());
        assert!(!JsonApiPredicate.should_compress(&response));
    }
}
