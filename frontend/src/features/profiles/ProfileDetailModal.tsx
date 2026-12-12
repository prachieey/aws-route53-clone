"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Badge, Button, Input, Modal, Select, useToast } from "@/components/ui";
import {
  addProfileAssociation,
  removeProfileAssociation,
} from "./profiles-api";
import type { DnsProfile, ProfileResourceType } from "./types";

export interface ProfileDetailModalProps {
  profile: DnsProfile | null;
  onClose: () => void;
  onUpdated: () => void;
  onUnauthorized?: () => void;
}

const RESOURCE_TYPE_OPTIONS = [
  { value: "VPC", label: "VPC" },
  { value: "HOSTED_ZONE", label: "Private Hosted Zone" },
  { value: "RESOLVER_RULE", label: "Resolver Rule" },
  { value: "FIREWALL_RULE_GROUP", label: "DNS Firewall Rule Group" },
] as const;

export function ProfileDetailModal({
  profile,
  onClose,
  onUpdated,
  onUnauthorized,
}: ProfileDetailModalProps) {
  const toast = useToast();
  const [resourceType, setResourceType] =
    useState<ProfileResourceType>("VPC");
  const [resourceId, setResourceId] = useState("");
  const [resourceName, setResourceName] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  if (!profile) {
    return null;
  }

  const handleAdd = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resourceId.trim()) {
      return;
    }
    setIsAdding(true);
    try {
      await addProfileAssociation(profile.id, {
        resource_type: resourceType,
        resource_id: resourceId.trim(),
        resource_name: resourceName.trim() || resourceId.trim(),
      });
      setResourceId("");
      setResourceName("");
      toast.success("Resource associated", `Added to ${profile.name}.`);
      onUpdated();
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
        }
        toast.error("Failed to associate resource", error.message);
      } else {
        toast.error("Failed to associate resource", "Please try again.");
      }
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemove = async (associationId: string) => {
    setRemovingId(associationId);
    try {
      await removeProfileAssociation(profile.id, associationId);
      toast.success("Association removed", `Updated ${profile.name}.`);
      onUpdated();
    } catch (error: unknown) {
      toast.error(
        "Failed to remove association",
        error instanceof ApiError ? error.message : "Please try again."
      );
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={profile.name}
      description={`Profile ID: ${profile.id} · ${profile.association_count} associated resource(s)`}
      size="lg"
      footer={
        <Button type="button" variant="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4 text-[13px]">
        <div className="rounded-[8px] border border-[#eaeded] bg-[#fafafa] p-3">
          <p className="mb-2 text-[12px] font-bold text-[#545b64] uppercase">
            Associate simulated resource
          </p>
          <form
            onSubmit={handleAdd}
            className="grid grid-cols-1 gap-2 sm:grid-cols-4"
          >
            <Select
              aria-label="Resource type"
              options={RESOURCE_TYPE_OPTIONS}
              value={resourceType}
              disabled={isAdding}
              onChange={(e) =>
                setResourceType(e.target.value as ProfileResourceType)
              }
            />
            <Input
              aria-label="Resource ID"
              placeholder="vpc-0a1b2c3d"
              value={resourceId}
              disabled={isAdding}
              onChange={(e) => setResourceId(e.target.value)}
            />
            <Input
              aria-label="Resource label"
              placeholder="prod-vpc (optional)"
              value={resourceName}
              disabled={isAdding}
              onChange={(e) => setResourceName(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              loading={isAdding}
              disabled={!resourceId.trim()}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
            >
              Associate
            </Button>
          </form>
        </div>

        <div>
          <h3 className="mb-2 text-[12px] font-bold text-[#545b64] uppercase">
            Associated resources ({profile.associations.length})
          </h3>
          {profile.associations.length === 0 ? (
            <p className="text-[#687078]">
              No resources associated with this profile yet.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {profile.associations.map((assoc) => (
                <li
                  key={assoc.id}
                  className="flex items-center justify-between gap-2 rounded-[8px] border border-[#eaeded] bg-white px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="info">{assoc.resource_type}</Badge>
                    <span className="truncate font-semibold text-[#16191f]">
                      {assoc.resource_name}
                    </span>
                    <span className="font-mono text-[12px] text-[#545b64]">
                      ({assoc.resource_id})
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={removingId === assoc.id}
                    aria-label={`Remove ${assoc.resource_id}`}
                    onClick={() => void handleRemove(assoc.id)}
                    className="rounded p-1 text-[#545b64] hover:bg-[#fdf3f1] hover:text-[#d13212] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
