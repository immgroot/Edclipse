import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { SearchInput } from "../components/ui/SearchInput";
import { AboutView } from "../views/AboutView";
import { Radio } from "../../../../src/components/ui/Radio";

describe("Phase 2.8 Batch 1 Desktop Primitives Battery", () => {
  describe("Button Component", () => {
    it("renders primary button with imperial amethyst styling", () => {
      render(<Button variant="primary">Launch Studio</Button>);
      const btn = screen.getByRole("button", { name: "Launch Studio" });
      expect(btn).toBeInTheDocument();
      expect(btn.className).toContain("bg-brand");
      expect(btn.className).toContain("text-white");
    });

    it("renders disabled button with readable text and no active hover shadow", () => {
      render(<Button disabled>Disabled Action</Button>);
      const btn = screen.getByRole("button", { name: "Disabled Action" });
      expect(btn).toBeDisabled();
      expect(btn.className).toContain("disabled:cursor-not-allowed");
      expect(btn.className).toContain("disabled:text-content-muted");
      expect(btn.className).toContain("disabled:shadow-none");
    });

    it("triggers onClick when clicked and not disabled", () => {
      const handleClick = vi.fn();
      render(<Button onClick={handleClick}>Click Me</Button>);
      fireEvent.click(screen.getByRole("button", { name: "Click Me" }));
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it("does not trigger onClick when disabled", () => {
      const handleClick = vi.fn();
      render(<Button disabled onClick={handleClick}>Click Me</Button>);
      fireEvent.click(screen.getByRole("button", { name: "Click Me" }));
      expect(handleClick).not.toHaveBeenCalled();
    });
  });

  describe("Badge Component", () => {
    it("renders brand variant with sovereign amethyst palette", () => {
      const { container } = render(<Badge variant="brand">v1.2.3</Badge>);
      const badge = container.querySelector("span.font-mono");
      expect(badge).toBeInTheDocument();
      expect(badge?.className).toContain("text-brand");
      expect(badge?.className).toContain("bg-brand/15");
    });

    it("renders neutral and status variants", () => {
      const { container } = render(<Badge variant="success">Verified</Badge>);
      const badge = container.querySelector("span.font-mono");
      expect(badge).toBeInTheDocument();
      expect(badge?.className).toContain("text-emerald-800");
    });
  });

  describe("Input Component", () => {
    it("links label htmlFor to input id using useId", () => {
      render(<Input label="Server Endpoint" placeholder="http://localhost:3000" />);
      const label = screen.getByText("Server Endpoint");
      const input = screen.getByPlaceholderText("http://localhost:3000");
      expect(label.getAttribute("for")).toBe(input.id);
    });

    it("renders error message with role='alert' and sets aria-invalid='true'", () => {
      render(<Input label="API Key" error="Invalid cryptographic signature" />);
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Invalid cryptographic signature");
      const input = screen.getByLabelText("API Key");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input.getAttribute("aria-describedby")).toBe(alert.id);
    });
  });

  describe("Select Component", () => {
    it("renders with options array and links label htmlFor", () => {
      const options = [
        { value: "cuda", label: "NVIDIA CUDA 12" },
        { value: "cpu", label: "CPU Inference" },
      ];
      render(<Select label="Compute Backend" options={options} defaultValue="cuda" />);
      const select = screen.getByLabelText("Compute Backend");
      expect(select).toBeInTheDocument();
      expect(screen.getByText("NVIDIA CUDA 12")).toBeInTheDocument();
    });

    it("renders with children when options prop is omitted", () => {
      render(
        <Select label="Model Size" defaultValue="base">
          <option value="tiny">Tiny (39M)</option>
          <option value="base">Base (74M)</option>
        </Select>
      );
      const select = screen.getByLabelText("Model Size");
      expect(select).toBeInTheDocument();
      expect(screen.getByText("Base (74M)")).toBeInTheDocument();
    });
  });

  describe("SearchInput Component", () => {
    it("renders clear button when value is present and calls onClear on click", () => {
      const handleClear = vi.fn();
      render(
        <SearchInput
          label="Filter Cues"
          value="Transcription cue"
          onChange={() => {}}
          onClear={handleClear}
        />
      );
      const clearBtn = screen.getByLabelText("Clear search");
      expect(clearBtn).toBeInTheDocument();
      fireEvent.click(clearBtn);
      expect(handleClear).toHaveBeenCalledTimes(1);
    });

    it("triggers onClear on Enter and Space keys", () => {
      const handleClear = vi.fn();
      render(
        <SearchInput
          label="Filter Cues"
          value="Keyword"
          onChange={() => {}}
          onClear={handleClear}
        />
      );
      const clearBtn = screen.getByLabelText("Clear search");
      fireEvent.keyDown(clearBtn, { key: "Enter" });
      expect(handleClear).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(clearBtn, { key: " " });
      expect(handleClear).toHaveBeenCalledTimes(2);
    });
  });

  describe("AboutView Clipboard & Overlay Badges", () => {
    it("copies build spec asynchronously and displays 'Copied'", async () => {
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      render(<AboutView hardware={{ gpu_name: "NVIDIA GeForce RTX 5080", gpu_vram_total_mb: 16384, cuda_available: true, compute_provider: "CUDA" } as any} />);
      const copyBtn = screen.getByRole("button", { name: /Copy Build Spec/i });
      fireEvent.click(copyBtn);

      expect(writeTextMock).toHaveBeenCalledTimes(1);
      expect(writeTextMock.mock.calls[0][0]).toContain("NVIDIA GeForce RTX 5080");
      expect(await screen.findByText(/Copied/i)).toBeInTheDocument();
    });

    it("handles clipboard rejection gracefully without showing 'Copied'", async () => {
      const writeTextMock = vi.fn().mockRejectedValue(new Error("Permission denied"));
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      render(<AboutView hardware={{ gpu_name: "NVIDIA GeForce RTX 5080", gpu_vram_total_mb: 16384, cuda_available: true, compute_provider: "CUDA" } as any} />);
      const copyBtn = screen.getByRole("button", { name: /Copy Build Spec/i });
      fireEvent.click(copyBtn);

      expect(writeTextMock).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(warnSpy).toHaveBeenCalled());
      expect(screen.queryByText(/Copied/i)).not.toBeInTheDocument();
      warnSpy.mockRestore();
    });

    it("renders overlay and overlay-brand badge variants", () => {
      const { container } = render(
        <>
          <Badge variant="overlay">Architecture</Badge>
          <Badge variant="overlay-brand">Advanced</Badge>
        </>
      );
      expect(container.querySelector(".bg-black\\/65")).toBeInTheDocument();
      expect(container.querySelector(".text-violet-300")).toBeInTheDocument();
    });
  });

  describe("Radio Component Group Synchronization", () => {
    it("renders uncontrolled radio group with three options and ensures exactly one indicator is selected", async () => {
      const { container } = render(
        <form>
          <Radio name="membership_tier" value="starter" label="Starter Tier" defaultChecked />
          <Radio name="membership_tier" value="pro" label="Pro Tier" />
          <Radio name="membership_tier" value="elite" label="Elite Tier" />
        </form>
      );

      const starterInput = screen.getByRole("radio", { name: /Starter Tier/i }) as HTMLInputElement;
      const proInput = screen.getByRole("radio", { name: /Pro Tier/i }) as HTMLInputElement;
      const eliteInput = screen.getByRole("radio", { name: /Elite Tier/i }) as HTMLInputElement;

      // 1. Initial State: Only Starter is selected
      expect(starterInput.checked).toBe(true);
      expect(proInput.checked).toBe(false);
      expect(eliteInput.checked).toBe(false);

      const dotsInitial = container.querySelectorAll(".scale-100");
      expect(dotsInitial.length).toBe(1); // Exactly one radio dot visible

      // 2. Click Pro radio
      fireEvent.click(proInput);
      expect(starterInput.checked).toBe(false);
      expect(proInput.checked).toBe(true);
      expect(eliteInput.checked).toBe(false);

      const dotsAfterPro = container.querySelectorAll(".scale-100");
      expect(dotsAfterPro.length).toBe(1); // Previous radio does NOT retain stale dot!

      // 3. Click Elite radio via label
      const eliteLabel = screen.getByText("Elite Tier");
      fireEvent.click(eliteLabel);
      expect(starterInput.checked).toBe(false);
      expect(proInput.checked).toBe(false);
      expect(eliteInput.checked).toBe(true);

      const dotsAfterElite = container.querySelectorAll(".scale-100");
      expect(dotsAfterElite.length).toBe(1); // Exactly Elite is selected!

      // 4. Form reset restores Starter
      const form = container.querySelector("form")!;
      fireEvent.reset(form);
      await waitFor(() => {
        expect(starterInput.checked).toBe(true);
      });
      expect(proInput.checked).toBe(false);
      expect(eliteInput.checked).toBe(false);
      expect(container.querySelectorAll(".scale-100").length).toBe(1);
    });

    it("renders controlled radio group with three options and updates correctly", () => {
      const ControlledWrapper = () => {
        const [tier, setTier] = React.useState("starter");
        return (
          <div>
            <Radio
              name="tier_ctrl"
              value="starter"
              label="Starter Tier"
              checked={tier === "starter"}
              onChange={() => setTier("starter")}
            />
            <Radio
              name="tier_ctrl"
              value="pro"
              label="Pro Tier"
              checked={tier === "pro"}
              onChange={() => setTier("pro")}
            />
            <Radio
              name="tier_ctrl"
              value="elite"
              label="Elite Tier"
              checked={tier === "elite"}
              onChange={() => setTier("elite")}
            />
          </div>
        );
      };

      const { container } = render(<ControlledWrapper />);

      const starterInput = screen.getByRole("radio", { name: /Starter Tier/i }) as HTMLInputElement;
      const proInput = screen.getByRole("radio", { name: /Pro Tier/i }) as HTMLInputElement;

      expect(starterInput.checked).toBe(true);
      expect(proInput.checked).toBe(false);
      expect(container.querySelectorAll(".scale-100").length).toBe(1);

      fireEvent.click(proInput);
      expect(starterInput.checked).toBe(false);
      expect(proInput.checked).toBe(true);
      expect(container.querySelectorAll(".scale-100").length).toBe(1);
    });

    it("respects disabled state and prevents selection", () => {
      const handleChange = vi.fn();
      render(
        <Radio
          name="disabled_test"
          value="locked"
          label="Locked Tier"
          disabled
          onChange={handleChange}
        />
      );

      const input = screen.getByRole("radio", { name: /Locked Tier/i }) as HTMLInputElement;
      expect(input).toBeDisabled();
      fireEvent.click(input);
      expect(handleChange).not.toHaveBeenCalled();
    });
  });
});
