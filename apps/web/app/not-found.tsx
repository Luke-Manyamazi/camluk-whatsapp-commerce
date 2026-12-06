import StatusPage from "@/components/system/status-page";

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="We couldn’t find that page"
      message="The link may be old, mistyped, or the page has moved. Let’s get you back on track."
    />
  );
}
