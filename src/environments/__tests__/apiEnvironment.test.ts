/**
 * @jest-environment node
 */

const mockGetState = jest.fn();

jest.mock("../../store/useApiEnvironmentStore", () => ({
  useApiEnvironmentStore: {
    getState: () => mockGetState(),
  },
}));

jest.mock("../environment", () => ({
  ENV: { API_URL: "https://api-gym-tracker.onrender.com/api" },
  PROD_API_URL: "https://api-gym-tracker.onrender.com/api",
  getLocalApiUrl: () => "http://localhost:3000/api",
}));

import {
  getApiBaseUrl,
  getSelectedApiEnvironment,
  resolveApiUrlForMode,
} from "../apiEnvironment";

describe("apiEnvironment", () => {
  beforeEach(() => {
    mockGetState.mockReturnValue({ mode: "default" });
  });

  it("resolveApiUrlForMode maps production and local", () => {
    expect(resolveApiUrlForMode("production")).toBe(
      "https://api-gym-tracker.onrender.com/api"
    );
    expect(resolveApiUrlForMode("local")).toBe("http://localhost:3000/api");
    expect(resolveApiUrlForMode("default")).toBe(
      "https://api-gym-tracker.onrender.com/api"
    );
  });

  it("getApiBaseUrl respects runtime mode override", () => {
    mockGetState.mockReturnValue({ mode: "local" });
    expect(getApiBaseUrl()).toBe("http://localhost:3000/api");

    mockGetState.mockReturnValue({ mode: "production" });
    expect(getApiBaseUrl()).toBe("https://api-gym-tracker.onrender.com/api");
  });

  it("getSelectedApiEnvironment infers production from default build URL", () => {
    mockGetState.mockReturnValue({ mode: "default" });
    expect(getSelectedApiEnvironment()).toBe("production");
  });

  it("getSelectedApiEnvironment returns explicit mode", () => {
    mockGetState.mockReturnValue({ mode: "local" });
    expect(getSelectedApiEnvironment()).toBe("local");
  });
});
