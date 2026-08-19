declare module "bun" {
  interface Env {
    CLARITY_API_KEY?: string;
    CAI_API_KEY?: string;
    CLARITY_BASE_URL?: string;
    CLARITY_TIMEOUT?: string;
    CLARITY_OUTPUT_DIR?: string;
    CLARITY_PUBLISH?: string;
    CLARITY_LITTERBOX_TIME?: string;
  }
}
