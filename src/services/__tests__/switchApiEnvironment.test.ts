/**
 * @jest-environment node
 */

const mockSetMode = jest.fn();
const mockLogout = jest.fn(async () => undefined);
const mockClearAuth = jest.fn(async () => undefined);
const mockResetCaches = jest.fn(async () => undefined);
const mockGetSelected = jest.fn(() => "production");
const mockGetApiBaseUrl = jest.fn(() => "http://localhost:3000/api");

jest.mock("../../store/useApiEnvironmentStore", () => ({
  useApiEnvironmentStore: {
    getState: () => ({
      mode: "production",
      setMode: mockSetMode,
    }),
  },
}));

jest.mock("../../store/useAuthStore", () => ({
  useAuthStore: {
    getState: () => ({
      logout: mockLogout,
      clearAuth: mockClearAuth,
    }),
  },
}));

jest.mock("../exerciseService", () => ({
  resetExerciseCatalogCaches: () => mockResetCaches(),
}));

jest.mock("../../environments/apiEnvironment", () => ({
  getSelectedApiEnvironment: () => mockGetSelected(),
  getApiBaseUrl: () => mockGetApiBaseUrl(),
}));

import { switchApiEnvironment } from "../switchApiEnvironment";

describe("switchApiEnvironment", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSelected.mockReturnValue("production");
    mockGetApiBaseUrl.mockReturnValue("http://localhost:3000/api");
  });

  it("no-ops when selection matches current", async () => {
    const result = await switchApiEnvironment("production");
    expect(result.changed).toBe(false);
    expect(mockSetMode).not.toHaveBeenCalled();
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it("logs out and resets caches before persisting the new mode", async () => {
    const order: string[] = [];
    mockLogout.mockImplementation(async () => {
      order.push("logout");
    });
    mockResetCaches.mockImplementation(async () => {
      order.push("caches");
    });
    mockSetMode.mockImplementation(() => {
      order.push("setMode");
    });

    const result = await switchApiEnvironment("local");
    expect(result.changed).toBe(true);
    expect(order).toEqual(["logout", "caches", "setMode"]);
    expect(mockSetMode).toHaveBeenCalledWith("local");
  });
});
