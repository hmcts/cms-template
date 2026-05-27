#!/bin/sh
set -e

# Create the two databases CCD needs in this Postgres instance.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" <<-EOSQL
  CREATE DATABASE "data-store";
  CREATE DATABASE "definition-store";
EOSQL
