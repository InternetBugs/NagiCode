# Product analytics

This build omits first-party analytics and mobile crash reporting. Keep client and account identifiers out of diagnostic events and WebSocket URLs. Resource history is local to the host. Diagnostic exports use the operator’s [OpenTelemetry configuration](../user/telemetry.md#export-diagnostics-to-your-own-opentelemetry-receiver).

Older managed policy documents can include a telemetry limit. The strict policy decoder accepts that field so upgrading preserves enforcement of the other limits. Legacy feedback records and cards remain readable on their original host.
