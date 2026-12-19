ALTER TABLE lyzana_users ADD COLUMN first_signed_in_at timestamptz;
ALTER TABLE lyzana_users ADD COLUMN profile_photo_url text;

-- Registration/provisioning is not evidence that an OTP sign-in happened.
-- Earlier sessions removed by logout cannot be reconstructed, so keep unknowns NULL.
UPDATE lyzana_users u SET first_signed_in_at = sessions.first_retained_sign_in
FROM (
  SELECT user_id, min(created_at) AS first_retained_sign_in
  FROM lyzana_sessions GROUP BY user_id
) sessions WHERE sessions.user_id = u.id;

-- Provisioning only: HTTPS URLs without user-info, or image assets under /assets/.
-- Relative paths permit neither dot segments nor encoded separators/traversal.
ALTER TABLE lyzana_users ADD CONSTRAINT lyzana_users_profile_photo_url_check CHECK (
  profile_photo_url IS NULL OR (
    char_length(profile_photo_url) BETWEEN 1 AND 2048 AND (
      profile_photo_url ~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?(/[A-Za-z0-9_~./?&=%+,:@!$()*;-]*)?$'
      OR profile_photo_url ~ '^/assets/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp)$'
    )
  )
);

CREATE INDEX lyzana_users_mode_first_sign_in_idx ON lyzana_users(auth_mode, first_signed_in_at, id)
  WHERE deleted_at IS NULL;
