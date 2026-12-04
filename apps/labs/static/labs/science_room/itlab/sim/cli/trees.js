// NOS CLI — rejim ağaclarının yığılması (cihaz növünə görə bir dəfə qurulur və keşlənir).
import {capsOf} from "./state.js";
import {buildConfig} from "./tree_config.js";
import {buildExec} from "./tree_exec.js";
import {buildIface} from "./tree_iface.js";
import {buildAcl, buildDhcp, buildLine, buildVlan, buildZone} from "./tree_modes.js";

const cache = new Map();

/** {user, priv, config, if, vlan, line, dhcp, acl, zone} — hər biri parser.js `grammar`-ıdır. */
export function grammarsFor(kind) {
    if (cache.has(kind)) return cache.get(kind);
    const caps = capsOf({kind});
    const grams = {
        user: buildExec(caps, false), priv: buildExec(caps, true), config: buildConfig(caps), if: buildIface(caps),
        vlan: buildVlan(), line: buildLine(), dhcp: buildDhcp(), acl: buildAcl(), zone: buildZone(),
    };
    cache.set(kind, grams);
    return grams;
}
