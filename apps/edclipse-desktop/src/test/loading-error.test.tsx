import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { LockedWelcomeScreen } from "../components/auth/LockedWelcomeScreen";
import * as authService from "../services/desktopAuth";
import * as envService from "../services/desktopEnvironment";

describe("LockedWelcomeScreen (Loading & Error States)", () => {
  const defaultProps = {
    onLoginSuccess: vi.fn(),
    serverUrl: "https://edclipse.com",
    isCheckingSession: false,
    initialError: null,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(envService, "checkServerConnectivity").mockImplementation(
      () => new Promise(() => {})
    );
  });

  it("renders the locked welcome screen with heading and login action", () => {
    render(<LockedWelcomeScreen {...defaultProps} />);

    expect(screen.getByText("Control Center Locked")).toBeInTheDocument();
    expect(
      screen.getByText(/Staff authentication required to unlock local neural tools/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sign In with Staff Account/i })
    ).toBeInTheDocument();
  });

  it("renders loading state spinner when validating existing session", () => {
    render(<LockedWelcomeScreen {...defaultProps} isCheckingSession={true} />);

    expect(
      screen.getByText("Validating staff session credentials...")
    ).toBeInTheDocument();
    // Action button should not be shown while checking session
    expect(
      screen.queryByRole("button", { name: /Sign In with Staff Account/i })
    ).not.toBeInTheDocument();
  });

  it("renders error alert banner when initialError is supplied", () => {
    render(
      <LockedWelcomeScreen
        {...defaultProps}
        initialError="Staff device trust token was revoked by administrator."
      />
    );

    expect(screen.getByText("Authentication Notice")).toBeInTheDocument();
    expect(
      screen.getByText("Staff device trust token was revoked by administrator.")
    ).toBeInTheDocument();
  });

  it("shows in-progress authorization state when browser auth begins", async () => {
    let statusCallback: ((status: string) => void) | undefined;
    vi.spyOn(authService, "initiateDesktopAuthorization").mockImplementation(
      (_serverUrl, onStatus) => {
        statusCallback = onStatus;
        return new Promise(() => {}); // Keep pending
      }
    );

    render(<LockedWelcomeScreen {...defaultProps} />);

    const authBtn = screen.getByRole("button", { name: /Sign In with Staff Account/i });
    fireEvent.click(authBtn);

    await waitFor(() => {
      expect(screen.getByText("Browser Consent in Progress")).toBeInTheDocument();
    });

    // Provide dynamic status update
    await act(async () => {
      statusCallback?.("Generating ephemeral PKCE challenge...");
    });

    await waitFor(() => {
      expect(
        screen.getByText("Generating ephemeral PKCE challenge...")
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("button", { name: /Cancel Authorization/i })
    ).toBeInTheDocument();
  });

  it("handles authorization cancellation and resets UI", async () => {
    const cancelSpy = vi.spyOn(authService, "cancelDesktopAuthorization").mockResolvedValue();
    vi.spyOn(authService, "initiateDesktopAuthorization").mockImplementation(
      () => new Promise(() => {})
    );

    render(<LockedWelcomeScreen {...defaultProps} />);

    fireEvent.click(screen.getByRole("button", { name: /Sign In with Staff Account/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cancel Authorization/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Cancel Authorization/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /Sign In with Staff Account/i })).toBeInTheDocument();
    });
  });

  it("displays and handles error thrown during authorization", async () => {
    vi.spyOn(authService, "initiateDesktopAuthorization").mockRejectedValue(
      new Error("OAuth PKCE authorization timed out (90s elapsed).")
    );

    render(<LockedWelcomeScreen {...defaultProps} />);

    fireEvent.click(screen.getByRole("button", { name: /Sign In with Staff Account/i }));

    await waitFor(() => {
      expect(screen.getByText("Authentication Notice")).toBeInTheDocument();
      expect(
        screen.getByText("Authentication timed out (90s elapsed). Please try again.")
      ).toBeInTheDocument();
    });
  });
});
