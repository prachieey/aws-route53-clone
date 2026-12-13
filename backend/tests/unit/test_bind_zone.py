from __future__ import annotations

from app.core.bind_zone import parse_bind_ttl, parse_bind_zone_file, render_bind_zone_file


def test_parse_bind_ttl_units() -> None:
    assert parse_bind_ttl("300") == 300
    assert parse_bind_ttl("1h") == 3600
    assert parse_bind_ttl("30m") == 1800
    assert parse_bind_ttl("1d12h") == 129600
    assert parse_bind_ttl("1w") == 604800
    assert parse_bind_ttl("invalid") is None


def test_parse_bind_zone_file_all_nine_types_and_directives() -> None:
    zone_text = """
; Sample BIND zone file
$ORIGIN example.com.
$TTL 1h

@ 3600 IN SOA ns1.example.com. admin.example.com. (
    2026121201 ; serial
    7200       ; refresh
    3600       ; retry
    1209600    ; expire
    300        ; minimum
)

@       IN  A     203.0.113.10
        IN  A     203.0.113.11 ; inherited owner + multi-value merge
@       IN  AAAA  2001:db8::1
www     300 IN CNAME app.example.net.
@       IN  TXT   "v=spf1 include:_spf.example.com; ~all"
@       IN  MX    10 mail1.example.com.
@       IN  MX    20 mail2
@       IN  NS    ns1.example.net.
ptr     IN  PTR   host.example.com.
_sip._tcp IN SRV  10 60 5060 sip.example.com.
@       IN  CAA   0 issue "letsencrypt.org"
"""
    result = parse_bind_zone_file(zone_text, "example.com")
    assert result.errors == []
    assert any("SOA" in w for w in result.warnings)

    by_key = {(rec.name, rec.record_type): rec for rec in result.records}
    assert len(by_key) == 9
    assert by_key[("example.com", "A")].values == ["203.0.113.10", "203.0.113.11"]
    assert by_key[("example.com", "A")].ttl == 3600
    assert by_key[("example.com", "AAAA")].values == ["2001:db8::1"]
    assert by_key[("www.example.com", "CNAME")].values == ["app.example.net"]
    assert by_key[("www.example.com", "CNAME")].ttl == 300
    assert by_key[("example.com", "TXT")].values == ['"v=spf1 include:_spf.example.com; ~all"']
    assert by_key[("example.com", "MX")].values == [
        "10 mail1.example.com",
        "20 mail2.example.com",
    ]
    assert by_key[("example.com", "NS")].values == ["ns1.example.net"]
    assert by_key[("ptr.example.com", "PTR")].values == ["host.example.com"]
    assert by_key[("_sip._tcp.example.com", "SRV")].values == ["10 60 5060 sip.example.com"]
    assert by_key[("example.com", "CAA")].values == ['0 issue "letsencrypt.org"']


def test_parse_bind_zone_file_detects_apex_cname_coexistence_and_invalid_lines() -> None:
    zone_text = """
$ORIGIN example.com.
@       IN CNAME target.example.net.
api     IN A     198.51.100.1
api     IN CNAME other.example.net.
bad     IN A     999.999.999.999
outside.org. IN A 198.51.100.2
ok      IN A     198.51.100.10
"""
    result = parse_bind_zone_file(zone_text, "example.com")

    valid_records = [r for r in result.records if r.status == "valid"]
    invalid_records = [r for r in result.records if r.status == "invalid"]

    assert [(r.name, r.record_type) for r in valid_records] == [("ok.example.com", "A")]
    assert len(invalid_records) == 2  # api A + api CNAME coexist conflict
    error_messages = " ".join(err.message for err in result.errors)
    assert "apex" in error_messages.lower()
    assert "coexist" in error_messages.lower()
    assert "outside.org" in error_messages


def test_render_bind_zone_file_round_trip() -> None:
    rendered = render_bind_zone_file(
        zone_id="Z0123456789ABCDEF",
        zone_name="example.com",
        zone_type="public",
        records=[
            ("example.com", "A", 300, ["203.0.113.10", "203.0.113.11"], "Web servers"),
            ("example.com", "MX", 3600, ["10 mail.example.com"], ""),
            ("_sip._tcp.example.com", "SRV", 600, ["10 60 5060 sip.example.com"], ""),
            ("example.com", "CAA", 300, ['0 issue "letsencrypt.org"'], ""),
        ],
    )
    assert "$ORIGIN example.com." in rendered
    reparsed = parse_bind_zone_file(rendered, "example.com")
    assert reparsed.errors == []
    assert len(reparsed.records) == 4
    assert reparsed.records[0].values == ["203.0.113.10", "203.0.113.11"]
    assert reparsed.records[1].values == ["10 mail.example.com"]
    assert reparsed.records[2].values == ["10 60 5060 sip.example.com"]
    assert reparsed.records[3].values == ['0 issue "letsencrypt.org"']


def test_bind_relative_and_absolute_target_resolution_across_types() -> None:
    zone_text = """
$ORIGIN example.com.
$TTL 300

; Dotted relative targets must append $ORIGIN; trailing-dot targets stay absolute
cname-rel   IN CNAME app.sub
cname-abs   IN CNAME app.other.net.
cname-at    IN CNAME @
mx-test     IN MX    10 mail.sub
mx-test     IN MX    20 mail.other.net.
ns-test     IN NS    ns1.sub
ns-test     IN NS    ns2.other.net.
ptr-rel     IN PTR   host.sub
ptr-abs     IN PTR   host.other.net.
_sip._tcp   IN SRV   10 60 5060 sip.sub
_sip._tcp   IN SRV   20 40 5061 sip.other.net.
_none._tcp  IN SRV   0 0 0 .
"""
    result = parse_bind_zone_file(zone_text, "example.com")
    assert result.errors == []

    by_key = {(rec.name, rec.record_type): rec for rec in result.records}
    assert by_key[("cname-rel.example.com", "CNAME")].values == ["app.sub.example.com"]
    assert by_key[("cname-abs.example.com", "CNAME")].values == ["app.other.net"]
    assert by_key[("cname-at.example.com", "CNAME")].values == ["example.com"]
    assert by_key[("mx-test.example.com", "MX")].values == [
        "10 mail.sub.example.com",
        "20 mail.other.net",
    ]
    assert by_key[("ns-test.example.com", "NS")].values == [
        "ns1.sub.example.com",
        "ns2.other.net",
    ]
    assert by_key[("ptr-rel.example.com", "PTR")].values == ["host.sub.example.com"]
    assert by_key[("ptr-abs.example.com", "PTR")].values == ["host.other.net"]
    assert by_key[("_sip._tcp.example.com", "SRV")].values == [
        "10 60 5060 sip.sub.example.com",
        "20 40 5061 sip.other.net",
    ]
    assert by_key[("_none._tcp.example.com", "SRV")].values == ["0 0 0 ."]


def test_bind_relative_and_invalid_origin_directives() -> None:
    zone_text = """
$ORIGIN example.com.
$TTL 300
root-host   IN A 203.0.113.1

; Relative $ORIGIN appends to current origin (example.com -> sub.example.com)
$ORIGIN sub
web         IN A 203.0.113.2
mail        IN MX 10 mx.internal

; Nested relative $ORIGIN (sub.example.com -> api.sub.example.com)
$ORIGIN api
@           IN A 203.0.113.3

; @ keeps current origin unchanged
$ORIGIN @
v2          IN A 203.0.113.4

; Invalid $ORIGIN records an error and does not corrupt current origin
$ORIGIN ..invalid..
v3          IN A 203.0.113.5

; Absolute $ORIGIN resets back to example.com
$ORIGIN example.com.
back        IN A 203.0.113.6
"""
    result = parse_bind_zone_file(zone_text, "example.com")
    assert len(result.errors) == 1
    assert "Invalid $ORIGIN directive" in result.errors[0].message

    by_key = {(rec.name, rec.record_type): rec for rec in result.records}
    assert by_key[("root-host.example.com", "A")].values == ["203.0.113.1"]
    assert by_key[("web.sub.example.com", "A")].values == ["203.0.113.2"]
    assert by_key[("mail.sub.example.com", "MX")].values == ["10 mx.internal.sub.example.com"]
    assert by_key[("api.sub.example.com", "A")].values == ["203.0.113.3"]
    assert by_key[("v2.api.sub.example.com", "A")].values == ["203.0.113.4"]
    assert by_key[("v3.api.sub.example.com", "A")].values == ["203.0.113.5"]
    assert by_key[("back.example.com", "A")].values == ["203.0.113.6"]


def test_bind_post_grouping_invalid_cname_is_preserved_in_records_and_unknown_directives_warn() -> (
    None
):
    zone_text = """
$ORIGIN example.com.
$ORIGIN2 ignored.example.com.
$TTL 300
$TTL_CUSTOM 600
alias   IN CNAME target1.example.net.
alias   IN CNAME target2.example.net.
ok      IN A     203.0.113.9
"""
    result = parse_bind_zone_file(zone_text, "example.com")
    assert any("$ORIGIN2" in w for w in result.warnings)
    assert any("$TTL_CUSTOM" in w for w in result.warnings)
    assert len(result.errors) == 1

    by_key = {(rec.name, rec.record_type): rec for rec in result.records}
    assert ("alias.example.com", "CNAME") in by_key
    assert by_key[("alias.example.com", "CNAME")].status == "invalid"
    assert by_key[("ok.example.com", "A")].status == "valid"

    rendered = render_bind_zone_file(
        zone_id="Z123",
        zone_name="example.com",
        zone_type="public",
        records=[("ok.example.com", "A", 300, ["203.0.113.9"], "line1\r\nline2")],
    )
    assert "\r" not in rendered
    assert "; line1  line2" in rendered
