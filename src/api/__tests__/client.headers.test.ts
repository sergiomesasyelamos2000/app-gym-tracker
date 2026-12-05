/**
 * @jest-environment node
 */
import { apiFetch } from "../client";

const mockGetState = jest.fn();

jest.mock("../../store/useAuthStore", () => ({
  useAuthStore: {
    getState: () => mockGetState(),
  },
}));

jest.mock("../../environments/apiEnvironment", () => ({
  getApiBaseUrl: () => "https://api.example.com",
}));

describe("apiFetch auth headers", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockGetState.mockReturnValue({
      accessToken: "access-token-123",
      refreshToken: null,
      updateTokens: jest.fn(),
      logout: jest.fn(),
    });
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (key: string) =>
          key.toLowerCase() === "content-type" ? "application/json" : null,
      },
      json: async () => ({ ok: true }),
      text: async () => "",
    })) as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it("keeps Authorization when caller passes Content-Type headers", async () => {
    await apiFetch("exercises", {
      method: "POST",
      body: JSON.stringify({ name: "Press" }),
      headers: {
        "Content-Type": "application/json",
      },
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer access-token-123");
    expect(init.headers["Content-Type"]).toBe("application/json");
  });
});
