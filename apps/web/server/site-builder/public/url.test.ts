import { describe, expect, it } from "vitest";
import { validatePublicUrl } from "./url";

describe("validatePublicUrl", () => {
  it("accepts public http(s) hostnames and drops query string and fragment", () => {
    expect(validatePublicUrl("pelda-plebania.hu")).toEqual({
      startUrl: "https://pelda-plebania.hu/",
      host: "pelda-plebania.hu",
    });
    expect(validatePublicUrl("http://Pelda.hu/hirek?token=SECRET&a=1#x")).toEqual({
      startUrl: "http://pelda.hu/hirek",
      host: "pelda.hu",
    });
    expect(validatePublicUrl("https://pelda.hu:443/")?.host).toBe("pelda.hu");
  });

  it.each([
    "ftp://pelda.hu",
    "javascript:alert(1)",
    "https://127.0.0.1/",
    "https://8.8.8.8/",
    "https://[2001:db8::1]/",
    "https://2130706433/",
    "https://localhost/",
    "https://intranet/",
    "https://pelda.local/",
    "https://pelda.hu:8080/",
    "https://pelda.hu:22/",
    "https://user:pass@pelda.hu/",
    "https://169.254.169.254/latest",
    "",
    "not a url",
    `https://pelda.hu/${"a".repeat(400)}`,
  ])("refuses %s", (input) => {
    expect(validatePublicUrl(input)).toBeNull();
  });
});
