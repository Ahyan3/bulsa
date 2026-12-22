import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function NotFoundCard({ title, text, href, action }: { title: string; text: string; href: string; action: string }) {
  return (
    <Card className="grid gap-3">
      <div>
        <h1 className="font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      <Link href={href} className={buttonVariants()}>
        {action}
      </Link>
    </Card>
  );
}
