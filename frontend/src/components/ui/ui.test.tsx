import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Badge,
  Breadcrumb,
  Button,
  ConfirmDialog,
  Dropdown,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Table,
  ToastProvider,
  useToast,
  type TableColumn,
} from "./index";

describe("Reusable UI Components", () => {
  it("renders Button with loading and disabled states", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button variant="primary" onClick={onClick}>
        Create Zone
      </Button>
    );

    const btn = screen.getByRole("button", { name: "Create Zone" });
    expect(btn).toBeEnabled();
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="primary" loading onClick={onClick}>
        Create Zone
      </Button>
    );
    expect(screen.getByRole("button", { name: "Create Zone" })).toBeDisabled();
  });

  it("renders Input and Select with accessible labels and error alerts", () => {
    render(
      <div>
        <Input
          label="Domain name"
          name="domain"
          error="Domain name is required."
        />
        <Select
          label="Zone type"
          name="zoneType"
          options={[
            { label: "Public", value: "public" },
            { label: "Private", value: "private" },
          ]}
          error="Select a valid zone type."
        />
      </div>
    );

    const input = screen.getByLabelText("Domain name");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Domain name is required.")).toHaveAttribute(
      "role",
      "alert"
    );

    const select = screen.getByLabelText("Zone type");
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Select a valid zone type.")).toHaveAttribute(
      "role",
      "alert"
    );
  });

  it("renders Badge and Breadcrumb with current page semantics", () => {
    render(
      <div>
        <Badge variant="success">Active</Badge>
        <Breadcrumb
          items={[
            { label: "Route 53", href: "/" },
            { label: "Hosted Zones" },
          ]}
        />
      </div>
    );

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Route 53" })).toHaveAttribute(
      "href",
      "/"
    );
    expect(screen.getByText("Hosted Zones")).toHaveAttribute(
      "aria-current",
      "page"
    );
  });

  it("opens and closes Modal on Escape and handles ConfirmDialog actions", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    const { rerender } = render(
      <Modal isOpen onClose={onClose} title="Zone Details">
        <p>Zone content</p>
      </Modal>
    );

    expect(screen.getByRole("dialog", { name: "Zone Details" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmDialog
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        title="Delete hosted zone"
        message="Are you sure you want to delete this zone?"
        confirmLabel="Delete"
      />
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("opens Dropdown menu and triggers item selection", async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();

    render(
      <Dropdown
        triggerLabel="Account"
        header={<div>admin@example.com</div>}
        items={[
          {
            id: "logout",
            label: "Sign out",
            onSelect: onSignOut,
            danger: true,
          },
        ]}
      />
    );

    await user.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByText("admin@example.com")).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("implements full menu-button keyboard behavior: Enter, Space, Arrows, wrap, skip disabled, Home/End, Escape, Tab/Shift+Tab, outside click, and reopen", async () => {
    const user = userEvent.setup();

    render(
      <div>
        <button type="button">Before trigger</button>
        <Dropdown
          triggerLabel="Account menu"
          items={[
            { id: "disabled-first", label: "Disabled first", onSelect: vi.fn(), disabled: true },
            { id: "profile", label: "Profile", onSelect: vi.fn() },
            { id: "disabled-mid", label: "Disabled middle", onSelect: vi.fn(), disabled: true },
            { id: "settings", label: "Settings", onSelect: vi.fn() },
            { id: "logout", label: "Sign out", onSelect: vi.fn(), danger: true },
            { id: "disabled-last", label: "Disabled last", onSelect: vi.fn(), disabled: true },
          ]}
        />
        <button type="button">After trigger</button>
      </div>
    );

    const beforeBtn = screen.getByRole("button", { name: "Before trigger" });
    const trigger = screen.getByRole("button", { name: "Account menu" });
    const afterBtn = screen.getByRole("button", { name: "After trigger" });

    // 1. Enter opens menu and focuses first enabled item (skips disabled first)
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeVisible();
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "Profile" })
    );

    // 9. Escape closes and restores trigger focus
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    // 2. Space opens menu and focuses first enabled item
    await user.keyboard(" ");
    expect(screen.getByRole("menu")).toBeVisible();
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "Profile" })
    );
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(trigger);

    // 3. ArrowDown opens menu and focuses first enabled item
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menu")).toBeVisible();
    const profile = screen.getByRole("menuitem", { name: "Profile" });
    const settings = screen.getByRole("menuitem", { name: "Settings" });
    const logout = screen.getByRole("menuitem", { name: "Sign out" });
    expect(document.activeElement).toBe(profile);

    // 5 & 7. ArrowDown skips disabled middle item and moves to Settings -> Sign out
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(settings);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(logout);

    // 6. ArrowDown wraps from last enabled item to first enabled item
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(profile);

    // 6. ArrowUp wraps from first enabled item to last enabled item (skips disabled last)
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(logout);

    // 5 & 7. ArrowUp skips disabled middle item
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(settings);

    // 8. Home and End navigation
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(profile);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(logout);

    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(trigger);

    // 4. ArrowUp on closed trigger opens menu and focuses last enabled item
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("menu")).toBeVisible();
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "Sign out" })
    );

    // 10. Tab closes menu and moves focus to next control after trigger
    await user.tab();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(afterBtn);

    // 10. Shift+Tab from open menu closes menu and moves focus to control before trigger
    trigger.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menu")).toBeVisible();
    await user.tab({ shift: true });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(beforeBtn);

    // 11. Outside click dismisses menu
    await user.click(trigger);
    expect(screen.getByRole("menu")).toBeVisible();
    fireEvent.mouseDown(afterBtn);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // 12. Reopening after dismissal works normally
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeVisible();
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "Profile" })
    );
  });

  it("renders Table rows, sortable header, loading state, and empty state", async () => {
    const user = userEvent.setup();
    const onSort = vi.fn();

    interface Row {
      id: string;
      name: string;
    }

    const columns: TableColumn<Row>[] = [
      {
        key: "name",
        header: "Domain",
        sortable: true,
        render: (row) => row.name,
      },
    ];

    const { rerender } = render(
      <Table
        columns={columns}
        data={[{ id: "Z1", name: "example.com" }]}
        rowKey={(row) => row.id}
        sortBy="name"
        sortDirection="asc"
        onSort={onSort}
      />
    );

    expect(screen.getByText("example.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Domain" }));
    expect(onSort).toHaveBeenCalledWith("name");

    rerender(
      <Table
        columns={columns}
        data={[]}
        rowKey={(row) => row.id}
        isLoading
        loadingLabel="Fetching zones..."
      />
    );
    expect(screen.getByText("Fetching zones...")).toBeInTheDocument();

    rerender(
      <Table
        columns={columns}
        data={[]}
        rowKey={(row) => row.id}
        emptyTitle="No hosted zones"
      />
    );
    expect(screen.getByText("No hosted zones")).toBeInTheDocument();
  });

  it("renders EmptyState and ErrorState with retry callback", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <div>
        <EmptyState title="Nothing here" description="Create an item first." />
        <ErrorState
          title="Load failed"
          message="Could not connect to backend."
          onRetry={onRetry}
        />
      </div>
    );

    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not connect to backend."
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows and dismisses notifications via ToastProvider", async () => {
    const user = userEvent.setup();

    function ToastDemo() {
      const toast = useToast();
      return (
        <Button
          onClick={() => toast.success("Zone created", "example.com is ready.")}
        >
          Trigger toast
        </Button>
      );
    }

    render(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>
    );

    await user.click(screen.getByRole("button", { name: "Trigger toast" }));
    expect(screen.getByText("Zone created")).toBeInTheDocument();
    expect(screen.getByText("example.com is ready.")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Dismiss notification" })
    );
    expect(screen.queryByText("Zone created")).not.toBeInTheDocument();
  });

  it("traps Tab and Shift+Tab inside Modal, prevents background focus, and restores trigger focus on Escape and backdrop close", async () => {
    const user = userEvent.setup();

    function ModalHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open modal
          </button>
          <button type="button">Outside button</button>
          <Modal
            isOpen={open}
            onClose={() => setOpen(false)}
            title="Edit Zone"
            footer={
              <>
                <Button onClick={() => setOpen(false)}>Cancel</Button>
                <Button variant="primary">Save</Button>
              </>
            }
          >
            <Input label="Comment" name="comment" />
          </Modal>
        </div>
      );
    }

    render(<ModalHarness />);

    const openBtn = screen.getByRole("button", { name: "Open modal" });
    await user.click(openBtn);

    const closeBtn = screen.getByRole("button", { name: "Close dialog" });
    const commentInput = screen.getByLabelText("Comment");
    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    const saveBtn = screen.getByRole("button", { name: "Save" });
    const outsideBtn = screen.getByRole("button", { name: "Outside button" });

    // Initial focus moves to first focusable element inside the modal
    expect(closeBtn).toHaveFocus();

    // Forward Tab cycles through modal elements and wraps back to first
    await user.tab();
    expect(commentInput).toHaveFocus();
    await user.tab();
    expect(cancelBtn).toHaveFocus();
    await user.tab();
    expect(saveBtn).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Shift+Tab wraps from first back to last
    await user.tab({ shift: true });
    expect(saveBtn).toHaveFocus();

    // Programmatic focus outside modal is pulled back inside
    outsideBtn.focus();
    expect(closeBtn).toHaveFocus();

    // Escape closes modal and restores focus to trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();

    // Reopen and close via backdrop click -> focus restores to trigger
    await user.click(openBtn);
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.mouseDown(screen.getByTestId("modal-backdrop"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();
  });

  it("handles Modal with zero focusable children without escaping focus", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <div>
        <button type="button">Background action</button>
        <Modal
          isOpen
          onClose={onClose}
          title="Read-only notice"
          showCloseButton={false}
        >
          <p>Static content with no focusable controls.</p>
        </Modal>
      </div>
    );

    const dialog = screen.getByRole("dialog", { name: "Read-only notice" });
    expect(dialog).toHaveFocus();

    await user.tab();
    expect(dialog).toHaveFocus();

    await user.tab({ shift: true });
    expect(dialog).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
