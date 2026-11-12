import { Link } from "react-router-dom";

import { Button } from "../components/ui";

function NotFound() {
  return (
    <section className="section">
      <div className="content-width">
        <p className="eyebrow">
          404
        </p>

        <h1 className="display-md">
          This page doesn&apos;t
          <br />
          exist.
        </h1>

        <p className="text-muted">
          The link may be broken or the page
          may have moved.
        </p>

        <div style={{ marginTop: "2rem" }}>
          <Button as={Link} to="/">
            Back to home
          </Button>
        </div>
      </div>
    </section>
  );
}

export default NotFound;
