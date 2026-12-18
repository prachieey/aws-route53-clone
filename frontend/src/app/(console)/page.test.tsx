import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import DashboardPage from "./page";

describe("DashboardPage Coming Soon view", () => {
  it("renders AWS-style Coming Soon container with navigation back to Hosted Zones", () => {
    render(<DashboardPage />);

    expect(
      screen.getByRole("heading", { name: "Dashboard", level: 1 })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Coming Soon", level: 2 })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This feature is not included in the current implementation."
      )
    ).toBeInTheDocument();
    const backLink = screen.getByRole("link", { name: "Go to Hosted Zones" });
    expect(backLink).toHaveAttribute("href", "/hosted-zones");
  });
});
