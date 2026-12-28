"use client";
import { useState } from "react";
import { staffPermissions, type StaffPermission } from "@/contracts/models";
import type { Staff } from "@/contracts/staff";
import {
  FetchState,
  Feedback,
  useApi,
  useMutation,
} from "@/components/api-state";
import { ListPagination } from "@/components/list-pagination";
import { clubWarsApi } from "@/lib/api";

function Permissions({ selected = [] }: { selected?: StaffPermission[] }) {
  return (
    <fieldset>
      <legend>Permissions</legend>
      {staffPermissions.map((permission) => (
        <label key={permission}>
          <input
            type="checkbox"
            name="permissions"
            value={permission}
            defaultChecked={selected.includes(permission)}
          />{" "}
          {permission}
        </label>
      ))}
    </fieldset>
  );
}
function selectedPermissions(form: FormData) {
  return staffPermissions.filter((permission) =>
    form.getAll("permissions").includes(permission),
  );
}
function StaffEditor({
  staff,
  refresh,
}: {
  staff: Staff;
  refresh: () => Promise<void>;
}) {
  const mutation = useMutation(refresh);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        await mutation.run(() =>
          clubWarsApi.admin.staff.update(staff.id, {
            permissions: selectedPermissions(form),
            isActive: form.has("active"),
            version: staff.version,
          }),
        );
      }}
    >
      <h2>{staff.name}</h2>
      <p>{staff.email}</p>
      <fieldset disabled={mutation.pending}>
        <Permissions selected={staff.permissions} />
        <label>
          <input
            type="checkbox"
            name="active"
            defaultChecked={staff.isActive}
          />{" "}
          Active account
        </label>
        <button>Save staff access</button>
      </fieldset>
      <Feedback {...mutation} />
    </form>
  );
}
export function StaffManagement() {
  const [offset, setOffset] = useState(0);
  const source = useApi(clubWarsApi.admin.staff.list({ limit: 50, offset }));
  const mutation = useMutation(source.refresh);
  return (
    <>
      <h1>Staff permissions</h1>
      <section>
        <h2>Grant delegated access</h2>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const target = event.currentTarget;
            const form = new FormData(target);
            if (
              await mutation.run(() =>
                clubWarsApi.admin.staff.provision({
                  userId: String(form.get("userId") ?? ""),
                  permissions: selectedPermissions(form),
                }),
              )
            )
              target.reset();
          }}
        >
          <label>
            Existing Neon Auth user ID{" "}
            <input name="userId" required maxLength={200} />
          </label>
          <Permissions />
          <button disabled={mutation.pending}>Provision staff</button>
          <Feedback {...mutation} />
        </form>
      </section>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No delegated staff accounts.</p>}
        {source.data?.map((staff) => (
          <section key={`${staff.id}-${staff.version}`}>
            <StaffEditor staff={staff} refresh={source.refresh} />
          </section>
        ))}
      </FetchState>
      <ListPagination
        offset={offset}
        limit={50}
        nextOffset={source.nextOffset}
        loading={source.loading}
        onChange={setOffset}
      />
    </>
  );
}
