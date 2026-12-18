'use client';

import { useState } from 'react';
import { saveBranchAction } from '@/modules/org/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

/** Change a branch's name, its one-line address and the map pin sent on WhatsApp. */
export function BranchForm({
  branch,
  done,
}: {
  /** The map numbers are text here, so an empty box stays empty. */
  branch: { id: string; name: string; address: string; latitude: string; longitude: string };
  done: string;
}) {
  const [name, setName] = useState(branch.name);
  const [address, setAddress] = useState(branch.address);
  const [latitude, setLatitude] = useState(branch.latitude);
  const [longitude, setLongitude] = useState(branch.longitude);
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="form set-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveBranchAction({ id: branch.id, name, address, latitude, longitude }));
      }}
    >
      <label className="label" htmlFor="branch-name">
        Name
      </label>
      <input
        id="branch-name"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
        required
        minLength={2}
        maxLength={60}
        autoComplete="off"
      />
      <label className="label" htmlFor="branch-address">
        Address, on one line
      </label>
      <textarea
        id="branch-address"
        value={address}
        rows={3}
        maxLength={200}
        onChange={(event) => {
          setAddress(event.target.value.replace(/\n/g, ' '));
        }}
      />
      <fieldset className="set-pin">
        <legend className="label">Map pin</legend>
        <div className="set-pair">
          <label>
            <span>Latitude</span>
            <input
              value={latitude}
              onChange={(event) => {
                setLatitude(event.target.value);
              }}
              inputMode="decimal"
              maxLength={12}
              autoComplete="off"
              placeholder="12.9416"
            />
          </label>
          <label>
            <span>Longitude</span>
            <input
              value={longitude}
              onChange={(event) => {
                setLongitude(event.target.value);
              }}
              inputMode="decimal"
              maxLength={12}
              autoComplete="off"
              placeholder="77.6200"
            />
          </label>
        </div>
        <p className="note">
          The two numbers Google Maps shows when you press and hold on the entrance. Fill in both,
          or leave both empty.
        </p>
      </fieldset>
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        Save
      </button>
      <Problem text={problem} />
    </form>
  );
}
