import { Mail, MapPin, Phone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getPriceInfo, useQuery } from "wasp/client/operations";
import logo from "../static/logo.png";

/**
 * Harbour office contact details at the bottom of every customer page. The
 * details come from Settings (admin: Prices and rules), not from the code.
 */
export function SiteFooter() {
  const { t } = useTranslation();
  const { data } = useQuery(getPriceInfo);
  if (!data) return null;
  const { contactPhone: phone, contactEmail: email, contactAddress: address } =
    data;
  if (!phone && !email && !address) return null;

  return (
    <footer className="border-border bg-muted/40 mt-16 border-t print:hidden">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8 text-lg sm:flex-row sm:items-start sm:gap-6">
        <img
          src={logo}
          alt=""
          className="size-16 shrink-0"
          width={64}
          height={64}
        />
        <div>
          <h2 className="mb-2 text-xl font-semibold">
            {t("footer.contact")}
          </h2>
          <ul className="flex flex-col gap-2">
            {phone && (
              <li className="flex items-center gap-2">
                <Phone className="size-5 shrink-0" aria-hidden />
                <a
                  href={`tel:${phone.replace(/\s/g, "")}`}
                  className="text-primary font-medium underline"
                >
                  {phone}
                </a>
              </li>
            )}
            {email && (
              <li className="flex items-center gap-2">
                <Mail className="size-5 shrink-0" aria-hidden />
                <a
                  href={`mailto:${email}`}
                  className="text-primary font-medium break-all underline"
                >
                  {email}
                </a>
              </li>
            )}
            {address && (
              <li className="flex items-start gap-2">
                <MapPin className="mt-1 size-5 shrink-0" aria-hidden />
                <span>{address}</span>
              </li>
            )}
          </ul>
        </div>
      </div>
    </footer>
  );
}
