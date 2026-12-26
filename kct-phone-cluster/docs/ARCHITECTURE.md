# KCT Phone Cluster — Architecture Notes

Baseline: KCT Phone Cluster Architecture v0.2.1 (2026-12-26).

## Product boundary

A small hosting cluster made from Android phones. It is not a VPS replacement for critical workloads and is not full Kubernetes.

## Three separate compatibility layers

1. **Kubernetes API compatibility** — REST discovery/OpenAPI, versioned resources, metadata, selectors, watch/resourceVersion, pagination, patch, status subresources, authentication, authorization and admission semantics.
2. **Control plane** — API server, datastore, scheduler, controllers and leader election. These may be purpose-built, but behavior must be explicit and tested.
3. **Node runtime** — Android Node Agent and a deliberately limited workload runtime. It is not kubelet/CRI compatibility by implication.

## Initial scope

- Android is the primary node platform; iOS is not a control-plane voter.
- Phase 0 tests device survival before distributed systems work.
- V1 workload target: static web assets and WebAssembly services using wazero.
- No Docker Engine/containerd requirement.
- No arbitrary PHP/Python runtime, storage sharding, or full Kubernetes ecosystem in V1.

## Control plane principles

- Use 3 or 5 fixed voters; workers do not automatically become voters.
- Raft/consensus protects control-plane metadata only.
- Loss of quorum must reject writes.
- Never infer safe database failover from a missed heartbeat. Use fencing tokens at the data owner.
- Separate control-plane state from application data and encrypted off-cluster backups.

## Android constraints

- Prefer in-process components where feasible; do not assume an ELF executable can be launched from an arbitrary writable app directory.
- A native shared library (.so) is not the same thing as an executable ELF.
- Test foreground-service behavior, process death, reboot, thermal limits and OEM battery management on real devices.
- Foreground service is not an uptime guarantee.

## Networking

- First prove same-LAN connectivity.
- Public ingress (for example, a tunnel connector) does not provide the peer-to-peer connectivity required by a multi-voter control plane.
- Tunnel replicas are ingress availability, not a traffic-aware internal load balancer.
- The cluster router must route only to Ready/healthy workload endpoints.

## Phase gates

1. **Phase 0:** three-device survival experiment, seven days of observation.
2. **API feasibility:** prove API-server/datastore process model on Android ARM64 before building controllers.
3. **Node agent:** mTLS enrollment, Node/Lease reporting and lifecycle.
4. **HA decision:** benchmark candidates independently; do not select a datastore by assumption.
5. **Orchestration:** only after API/datastore decisions are supported by measurements.
