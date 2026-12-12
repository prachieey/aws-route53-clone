from __future__ import annotations

import pytest

from app.core.dns_validation import (
    MAX_MAILTO_COMPONENT_LENGTH,
    MAX_MAILTO_DECODE_PASSES,
    MAX_TTL,
    MIN_TTL,
    resolve_record_name_for_zone,
    validate_a_value,
    validate_aaaa_value,
    validate_caa_value,
    validate_cname_value,
    validate_mx_value,
    validate_ns_value,
    validate_ptr_value,
    validate_record_values,
    validate_srv_value,
    validate_ttl,
    validate_txt_value,
)
from app.core.domain import normalize_domain_name, normalize_hosted_zone_name


def test_validate_ttl_accepts_valid_integers_and_rejects_booleans_or_out_of_bounds() -> None:
    assert validate_ttl(MIN_TTL) == 0
    assert validate_ttl(300) == 300
    assert validate_ttl(MAX_TTL) == 2_147_483_647

    for invalid in (True, False, -1, MAX_TTL + 1, "300", 300.5, None):
        with pytest.raises(ValueError):
            validate_ttl(invalid)


def test_resolve_record_name_for_zone_handles_apex_subdomains_and_wildcards() -> None:
    zone = "example.com"
    assert resolve_record_name_for_zone("@", zone) == "example.com"
    assert resolve_record_name_for_zone("Example.COM.", zone) == "example.com"
    assert resolve_record_name_for_zone("api.Example.COM.", zone) == "api.example.com"
    assert resolve_record_name_for_zone("*.Example.COM.", zone) == "*.example.com"
    assert resolve_record_name_for_zone("*.sub.example.com", zone) == "*.sub.example.com"
    assert resolve_record_name_for_zone("_sip._tcp.example.com.", zone) == "_sip._tcp.example.com"

    for invalid in (
        "",
        "   ",
        "other.org",
        "notexample.com",
        "api.other.com",
        "*.*.example.com",
        "sub.*.example.com",
        "foo*.example.com",
        "bad.example.com...",
        "bad domain.example.com",
    ):
        with pytest.raises(ValueError):
            resolve_record_name_for_zone(invalid, zone)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("203.0.113.10", "203.0.113.10"),
        ("  0.0.0.0  ", "0.0.0.0"),
        ("255.255.255.255", "255.255.255.255"),
    ],
)
def test_validate_a_record_valid(raw: str, expected: str) -> None:
    assert validate_a_value(raw) == expected


@pytest.mark.parametrize(
    "invalid",
    [
        "",
        "2001:db8::1",
        "::1",
        "203.0.113.256",
        "203.0.113.10/24",
        "203.0.113.10:80",
        "example.com",
    ],
)
def test_validate_a_record_invalid(invalid: str) -> None:
    with pytest.raises(ValueError):
        validate_a_value(invalid)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2001:0db8:0000:0000:0000:0000:0000:0001", "2001:db8::1"),
        ("2001:DB8::ABCD", "2001:db8::abcd"),
        ("::1", "::1"),
    ],
)
def test_validate_aaaa_record_valid(raw: str, expected: str) -> None:
    assert validate_aaaa_value(raw) == expected


@pytest.mark.parametrize(
    "invalid",
    [
        "",
        "203.0.113.10",
        "fe80::1%eth0",
        "[2001:db8::1]",
        "2001:db8::1/64",
        "2001:db8:::1",
        "example.com",
    ],
)
def test_validate_aaaa_record_invalid(invalid: str) -> None:
    with pytest.raises(ValueError):
        validate_aaaa_value(invalid)


def test_validate_cname_ns_and_ptr_values() -> None:
    assert validate_cname_value("Target.Example.NET.") == "target.example.net"
    assert (
        validate_cname_value("_autodiscover._tcp.example.net.") == "_autodiscover._tcp.example.net"
    )
    assert validate_ns_value("NS1.Example.NET.") == "ns1.example.net"
    assert validate_ptr_value("Host.Example.COM.") == "host.example.com"

    for bad_target in ("", "203.0.113.10", "*.example.net", "bad target.net", "target.net..."):
        with pytest.raises(ValueError):
            validate_cname_value(bad_target)
        with pytest.raises(ValueError):
            validate_ns_value(bad_target)
        with pytest.raises(ValueError):
            validate_ptr_value(bad_target)

    # NS and PTR require strict hostname FQDNs (no underscores).
    with pytest.raises(ValueError):
        validate_ns_value("_ns.example.net")
    with pytest.raises(ValueError):
        validate_ptr_value("_ptr.example.net")

    # CNAME record set must contain exactly one value.
    with pytest.raises(ValueError, match="exactly one"):
        validate_record_values("CNAME", ["a.example.net", "b.example.net"])


def test_validate_txt_quoting_escaping_and_chunk_limits() -> None:
    # Unquoted text is wrapped canonically; quoted text round-trips idempotently.
    canonical = validate_txt_value("v=spf1 include:_spf.example.com ~all")
    assert canonical == '"v=spf1 include:_spf.example.com ~all"'
    assert validate_txt_value(canonical) == canonical

    # Internal quotes and backslashes are preserved losslessly.
    escaped = validate_txt_value('"hello \\"world\\" \\\\ path"')
    assert escaped == '"hello \\"world\\" \\\\ path"'
    assert validate_txt_value(escaped) == escaped

    # Multi-chunk >255-byte TXT values succeed when split into <=255-byte quoted chunks.
    multi = f'"{"a" * 255}" "{"b" * 120}"'
    assert validate_txt_value(multi) == multi

    # Decimal escapes (\065 -> 'A') decode cleanly to printable ASCII.
    assert validate_txt_value('"\\065BC"') == '"ABC"'

    for invalid_txt in (
        "",
        "   ",
        '""',
        '"unclosed',
        '"abc" trailing',
        '"abc""def"',
        '"bad\\"',
        '"bad\\xescape"',
        '"\\000"',
        "a" * 256,
        f'"{"a" * 256}"',
        "hello\x00world",
    ):
        with pytest.raises(ValueError):
            validate_txt_value(invalid_txt)


def test_validate_mx_values() -> None:
    assert validate_mx_value("10 Mail.Example.COM.") == "10 mail.example.com"
    assert validate_mx_value("0 mx.example.com") == "0 mx.example.com"
    assert validate_mx_value("65535 backup.example.com") == "65535 backup.example.com"

    for invalid_mx in (
        "",
        "10",
        "mail.example.com",
        "-1 mail.example.com",
        "65536 mail.example.com",
        "ten mail.example.com",
        "10 203.0.113.10",
        "10 *.example.com",
        "10 mail.example.com extra",
    ):
        with pytest.raises(ValueError):
            validate_mx_value(invalid_mx)


def test_validate_srv_values() -> None:
    assert validate_srv_value("10 20 5060 SIP.Example.COM.") == "10 20 5060 sip.example.com"
    assert validate_srv_value("0 0 0 target.example.com") == "0 0 0 target.example.com"
    assert validate_srv_value("0 0 0 .") == "0 0 0 ."
    assert validate_srv_value("10 5 5060 .") == "10 5 5060 ."
    assert (
        validate_srv_value("65535 65535 65535 target.example.com")
        == "65535 65535 65535 target.example.com"
    )

    for invalid_srv in (
        "",
        "10 20 5060",
        "0 0 0 ..",
        "-1 20 5060 .",
        "-1 20 5060 sip.example.com",
        "10 65536 5060 sip.example.com",
        "10 20 70000 sip.example.com",
        "10 20 port sip.example.com",
        "10 20 5060 203.0.113.10",
        "10 20 5060 *.example.com",
        "10 20 5060 sip.example.com extra",
    ):
        with pytest.raises(ValueError):
            validate_srv_value(invalid_srv)

    # "." is NOT allowed as an ordinary target for CNAME, MX, NS, PTR, or CAA.
    for other_validator, sample in (
        (validate_cname_value, "."),
        (validate_ns_value, "."),
        (validate_ptr_value, "."),
        (validate_mx_value, "10 ."),
        (validate_caa_value, '0 issue "."'),
    ):
        with pytest.raises(ValueError):
            other_validator(sample)


def test_validate_caa_values() -> None:
    assert validate_caa_value('0 issue "LetsEncrypt.ORG."') == '0 issue "letsencrypt.org"'
    canonical_with_params = validate_caa_value(
        '128 ISSUEWILD "sectigo.com; validationmethods=dns-01; accounturi=https://ca.example/1"'
    )
    assert (
        canonical_with_params
        == '128 issuewild "sectigo.com; validationmethods=dns-01; accounturi=https://ca.example/1"'
    )
    assert validate_caa_value(canonical_with_params) == canonical_with_params

    no_issuer = validate_caa_value('0 issue ";"')
    assert no_issuer == '0 issue ";"'
    assert validate_caa_value(no_issuer) == no_issuer

    assert (
        validate_caa_value('0 iodef "mailto:Security@Example.COM"')
        == '0 iodef "mailto:Security@example.com"'
    )
    mailto_with_plus_and_query = validate_caa_value(
        '0 iodef "mailto:sec.ops+caa@Example.COM?subject=CAA%20Alert&body=check"'
    )
    assert (
        mailto_with_plus_and_query
        == '0 iodef "mailto:sec.ops+caa@example.com?subject=CAA%20Alert&body=check"'
    )
    assert validate_caa_value(mailto_with_plus_and_query) == mailto_with_plus_and_query

    https_hostname = validate_caa_value(
        '255 iodef "https://CAA.Example.COM:8443/report?env=prod&msg=ok%201#s"'
    )
    assert https_hostname == '255 iodef "https://caa.example.com:8443/report?env=prod&msg=ok%201#s"'
    assert validate_caa_value(https_hostname) == https_hostname

    https_ipv4 = validate_caa_value('0 iodef "https://127.0.0.1/report?src=caa#top"')
    assert https_ipv4 == '0 iodef "https://127.0.0.1/report?src=caa#top"'
    assert validate_caa_value(https_ipv4) == https_ipv4

    https_ipv6 = validate_caa_value('0 iodef "https://[2001:0DB8::1]:8443/report?v=6#f"')
    assert https_ipv6 == '0 iodef "https://[2001:db8::1]:8443/report?v=6#f"'
    assert validate_caa_value(https_ipv6) == https_ipv6

    https_localhost = validate_caa_value('0 iodef "https://LocalHost/report"')
    assert https_localhost == '0 iodef "https://localhost/report"'
    assert validate_caa_value(https_localhost) == https_localhost

    http_intranet = validate_caa_value('0 iodef "http://Intranet:8080/status?ok=1"')
    assert http_intranet == '0 iodef "http://intranet:8080/status?ok=1"'
    assert validate_caa_value(http_intranet) == http_intranet

    # Exact length and decode-depth boundaries for mailto query values are accepted & idempotent.
    exact_len_val = "a" * MAX_MAILTO_COMPONENT_LENGTH
    exact_len_caa = f'0 iodef "mailto:sec@example.com?body={exact_len_val}"'
    assert validate_caa_value(exact_len_caa) == exact_len_caa

    exact_depth_val = ("%" + "25" * (MAX_MAILTO_DECODE_PASSES - 1)) + "41"
    exact_depth_caa = f'0 iodef "mailto:sec@example.com?subject={exact_depth_val}"'
    assert validate_caa_value(exact_depth_caa) == exact_depth_caa

    for invalid_caa in (
        "",
        "0 issue letsencrypt.org",
        '-1 issue "letsencrypt.org"',
        '256 issue "letsencrypt.org"',
        '0 unknown "letsencrypt.org"',
        '0 issue ""',
        '0 issue ";;"',
        '0 issue ";;;"',
        '0 issue "; validationmethods=dns-01"',
        '0 issue ";letsencrypt.org"',
        '0 issue "letsencrypt.org;"',
        '0 issue "letsencrypt.org; validationmethods=dns-01;"',
        '0 issue "letsencrypt.org;; validationmethods=dns-01"',
        '0 issue "203.0.113.10"',
        '0 issue "bad"quote.org"',
        '0 iodef ""',
        '0 iodef "mailto:a..b@example.com"',
        '0 iodef "mailto:.a@example.com"',
        '0 iodef "mailto:a.@example.com"',
        '0 iodef "mailto:<x>@example.com"',
        '0 iodef "mailto:%3Cx%3E@example.com"',
        '0 iodef "mailto:sec@example.com?subject=%gg"',
        '0 iodef "mailto:sec@example.com?badparam"',
        '0 iodef "mailto:a@example.com?subject=%0D%0ABcc%3Aevil%40example.net"',
        '0 iodef "mailto:a@example.com?subject=%0Dtest"',
        '0 iodef "mailto:a@example.com?subject=%0Atest"',
        '0 iodef "mailto:a@example.com?subject=%0d%0aBcc%3Aevil%40example.net"',
        '0 iodef "mailto:a@example.com?subject=%250D"',
        '0 iodef "mailto:a@example.com?subject=%250A"',
        '0 iodef "mailto:a@example.com?subject=%250D%250ABcc%3Aevil%40example.net"',
        '0 iodef "mailto:a@example.com?subject=%25250D%25250A"',
        '0 iodef "mailto:a@example.com?subject=%25250d%25250a"',
        '0 iodef "mailto:a@example.com?subject=%252525250D%252525250A"',
        '0 iodef "mailto:a@example.com?body=hello%00world"',
        '0 iodef "mailto:a@example.com?body=hello%2500world"',
        '0 iodef "mailto:a@example.com?body=hello%2509world"',
        '0 iodef "mailto:a@example.com?body=hello%7Fworld"',
        '0 iodef "mailto:a@example.com?body=hello%257fworld"',
        '0 iodef "mailto:a@example.com?body=hello\r\nworld"',
        '0 iodef "mailto:a@example.com?sub%0Aject=ok"',
        '0 iodef "mailto:a@example.com?sub%0dject=ok"',
        '0 iodef "mailto:a@example.com?sub%25250Aject=ok"',
        '0 iodef "mailto:a@example.com?sub%2500ject=ok"',
        f'0 iodef "mailto:a@example.com?body={"a" * (MAX_MAILTO_COMPONENT_LENGTH + 1)}"',
        f'0 iodef "mailto:a@example.com?subject=%{"25" * MAX_MAILTO_DECODE_PASSES}41"',
        f'0 iodef "mailto:a@example.com?subject=%{"25" * MAX_MAILTO_DECODE_PASSES}0D"',
        '0 iodef "https://-bad/report"',
        '0 iodef "https://bad-/report"',
        '0 iodef "https://bad_host/report"',
        '0 iodef "https://123/report"',
        '0 iodef "http://:80/path"',
        '0 iodef "http://%zz/"',
        '0 iodef "https://caa.example.com/report%2"',
        '0 iodef "https://caa.example.com/?q=%gg"',
        '0 iodef "http:///path"',
        '0 iodef "http://caa.example.com:/path"',
        '0 iodef "http://127.0.0.1:0/path"',
        '0 iodef "http://[::1]:0/path"',
        '0 iodef "http://caa.example.com:99999/path"',
        '0 iodef "https://999.999.999.999/report"',
        '0 iodef "https://127.0.0.1./report"',
        '0 iodef "https://2001:db8::1/report"',
        '0 iodef "https://[2001:db8:::1]/report"',
        '0 iodef "https://[fe80::1%25eth0]/report"',
        '0 iodef "https://[::1]extra/report"',
        '0 iodef "http://user:pass@caa.example.com/path"',
        '0 iodef "mailto://security@example.com"',
        '0 iodef "ftp://example.com/report"',
        '0 iodef "mailto:not-an-email"',
        '0 iodef "not-a-uri"',
    ):
        with pytest.raises(ValueError):
            validate_caa_value(invalid_caa)


def test_private_numeric_tld_domains_preserved_while_ipv4_literals_rejected() -> None:
    assert normalize_domain_name("Corp.123.") == "corp.123"
    assert normalize_hosted_zone_name("Corp.123.") == "corp.123"
    assert normalize_hosted_zone_name("Mail.Corp.123.") == "mail.corp.123"
    assert resolve_record_name_for_zone("api.corp.123.", "corp.123") == "api.corp.123"
    assert validate_cname_value("app.corp.123.") == "app.corp.123"
    assert validate_mx_value("10 mail.corp.123.") == "10 mail.corp.123"
    assert validate_ns_value("ns1.corp.123.") == "ns1.corp.123"
    assert validate_ptr_value("host.corp.123.") == "host.corp.123"
    assert validate_srv_value("10 20 8080 svc.corp.123.") == "10 20 8080 svc.corp.123"
    assert validate_caa_value('0 issue "ca.corp.123"') == '0 issue "ca.corp.123"'

    for ip_literal in ("192.0.2.1", "203.0.113.10", "203.0.113.10.", "127.0.0.1"):
        with pytest.raises(ValueError):
            normalize_hosted_zone_name(ip_literal)
        with pytest.raises(ValueError):
            validate_cname_value(ip_literal)
        with pytest.raises(ValueError):
            validate_ns_value(ip_literal)
        with pytest.raises(ValueError):
            validate_ptr_value(ip_literal)
        with pytest.raises(ValueError):
            validate_mx_value(f"10 {ip_literal}")
        with pytest.raises(ValueError):
            validate_srv_value(f"10 20 80 {ip_literal}")
        with pytest.raises(ValueError):
            validate_caa_value(f'0 issue "{ip_literal}"')


def test_validate_record_values_rejects_empty_and_duplicates() -> None:
    with pytest.raises(ValueError, match="At least one"):
        validate_record_values("A", [])

    with pytest.raises(ValueError, match="Duplicate value"):
        validate_record_values("A", ["203.0.113.10", " 203.0.113.10 "])

    with pytest.raises(ValueError, match="Duplicate value"):
        validate_record_values("AAAA", ["2001:0db8::1", "2001:DB8::1"])
