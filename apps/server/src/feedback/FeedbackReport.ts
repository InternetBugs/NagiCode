import { AgentFeedbackKind, AgentFeedbackTrace } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
export const FeedbackTrace = AgentFeedbackTrace;
const storedFields = {
  id: Schema.String,
  threadId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  source: Schema.Literals(["mcp", "cli"]),
  sent: Schema.Boolean,
};

export const FeedbackReport = Schema.Struct({
  kind: AgentFeedbackKind,
  subject: Schema.String,
  expected: Schema.String,
  actual: Schema.String,
  workaround: Schema.String,
  userRequested: Schema.Boolean,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace),
});

export type FeedbackReport = typeof FeedbackReport.Type;
export class FeedbackStorageError extends Schema.TaggedError<FeedbackStorageError>()(
  "FeedbackStorageError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Could not read agent feedback.";
  }
}
