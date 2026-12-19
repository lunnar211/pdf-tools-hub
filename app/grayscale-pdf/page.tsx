import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { GrayscalePdfTool } from "@/components/simple-new-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["grayscale-pdf"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <GrayscalePdfTool />
    </ClientToolPage>
  );
}
