"use client";

import Link from "next/link";
import { Button } from "@/components/ui";

export interface ComingSoonPageProps {
  title: string;
  description: string;
}

export function ComingSoonPage({ title, description }: ComingSoonPageProps) {
  return (
    <div className="max-w-[1160px] space-y-4">
      <div>
        <h1 className="!text-[20px] !leading-7 font-bold text-[#16191f]">
          {title}
        </h1>
        <p className="mt-0.5 text-[12.5px] leading-[18px] text-[#545b64]">
          {description}
        </p>
      </div>

      <section
        aria-label={`${title} coming soon`}
        className="rounded-[6px] border border-[#d5dbdb] bg-white p-6"
      >
        <h2 className="text-[16px] leading-6 font-bold text-[#16191f]">
          Coming Soon
        </h2>
        <p className="mt-2 text-[13px] leading-5 text-[#414d5c]">
          {description}
        </p>
        <p className="mt-2.5 text-[12.5px] leading-5 text-[#545b64]">
          This feature is not included in the current implementation.
        </p>
        <div className="mt-4">
          <Link href="/hosted-zones">
            <Button type="button" variant="primary" size="md">
              Go to Hosted Zones
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
