import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { AnnotateTool } from "@/components/interactive-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["annotate-pdf"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <AnnotateTool />
    </ClientToolPage>
  );
}
