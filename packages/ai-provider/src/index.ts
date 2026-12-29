// The ways an AI request gets answered, and the fake provider that lets every test run with no key and no cost (N1).
// The real provider asks Claude through `createAnthropicTransport`, the one file that has the SDK; the tests give the provider a fake transport.
export { createFakeProvider, type FakeProviderOptions } from "./fake-provider.js";
export { createProviderFulfiller, type ProviderFulfillerOptions } from "./provider-fulfiller.js";
export {
  createMcpFulfiller,
  DEFAULT_MCP_TIMEOUT_MS,
  type McpFulfillerOptions,
} from "./mcp-fulfiller.js";
export { fixtureKey } from "./fixture-key.js";
export { writeFixture, type FakeFixture, type FakeStep } from "./fixture-file.js";
export {
  RecordInterrupted,
  recordFixtures,
  type RecordOptions,
  type RecordResult,
} from "./record.js";
export {
  createClaudeProvider,
  type ClaudeCall,
  type ClaudeProviderOptions,
  type ClaudeReply,
  type ClaudeTransport,
} from "./claude.js";
export {
  createAnthropicTransport,
  classifyFailure,
  type AnthropicTransportOptions,
} from "./anthropic-transport.js";
export { costOf, MODEL_OF_TIER } from "./models.js";
