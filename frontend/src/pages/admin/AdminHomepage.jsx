import { useCallback, useEffect, useState } from "react";
import { Button, EmptyState, FormField, Input, Skeleton, useToast } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { getAdminSettings, updateAdminSettings } from "../../services/admin";
import { PageHeading } from "./AdminShared";

export default function AdminHomepage() {
  const { token } = useAuth();
  const toast = useToast();
  const [heroImageUrl, setHeroImageUrl] = useState("");
  const [defaultHeroImageUrl, setDefaultHeroImageUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await getAdminSettings(token);
      setHeroImageUrl(data.settings?.heroImageUrl || "");
      setDefaultHeroImageUrl(data.defaultHeroImageUrl || "");
      setPreviewError(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const previewUrl = heroImageUrl.trim() || defaultHeroImageUrl;

  async function save(event) {
    event.preventDefault();

    try {
      setSaving(true);
      const data = await updateAdminSettings({ heroImageUrl }, token);
      setHeroImageUrl(data.settings?.heroImageUrl || "");
      setDefaultHeroImageUrl(data.defaultHeroImageUrl || "");
      toast.success("Home page background saved.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-page">
      <PageHeading
        eyebrow="Hubsafari admin"
        title="Home page"
        description="Manage the imagery travelers see first. Update the hero background here and it appears on the customer site immediately — no redeploy needed."
      />

      {loading ? (
        <Skeleton height="360px" />
      ) : error ? (
        <EmptyState
          title="Home page settings unavailable"
          description={error}
          action={
            <button className="btn btn-primary" onClick={load}>
              Try again
            </button>
          }
        />
      ) : (
        <form className="admin-form" onSubmit={save}>
          <FormField
            label="Hero background image URL"
            helperText="Paste a direct image URL (http or https) or a site path like /images/home-hero.jpg. Leave blank to use the default Hubsafari background."
          >
            <Input
              name="heroImageUrl"
              type="text"
              inputMode="url"
              placeholder="https://example.com/hero.jpg or /images/home-hero.jpg"
              value={heroImageUrl}
              onChange={(event) => {
                setHeroImageUrl(event.target.value);
                setPreviewError(false);
              }}
            />
          </FormField>

          <div className="admin-image-preview">
            {previewUrl && !previewError ? (
              <img
                src={previewUrl}
                alt="Hero background preview"
                onError={() => setPreviewError(true)}
              />
            ) : (
              <span>
                {previewUrl
                  ? "Preview unavailable for this URL."
                  : "No image preview available."}
              </span>
            )}
          </div>

          <div className="admin-actions">
            <Button type="submit" loading={saving}>
              Save background
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={
                !defaultHeroImageUrl ||
                heroImageUrl === defaultHeroImageUrl
              }
              onClick={() => setHeroImageUrl(defaultHeroImageUrl)}
            >
              Use default image
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
