/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** "1" only in the e2e build: compiles in the test-only command bridge. */
  readonly VITE_TEST_BRIDGE?: string;
}
