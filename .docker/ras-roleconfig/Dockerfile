# Derived RAS image that adds a DTSSE role catalogue to the baked-in
# roleconfig/ directory.
#
# Why this is needed:
# RAS validates every case-role creation against a role catalogue read
# from the `roleconfig/` classpath directory inside its jar (a hard-coded
# path, read once at boot — no env override). It only knows the roles
# HMCTS jurisdictions have contributed to the am-role-assignment-service
# repo. Our project-specific [SPONSOR_1]/[SPONSOR_2] roles aren't in it,
# so RAS rejects them with 422 at the pattern-validation stage.
#
# The production-correct fix is a role_dtsse.json PR'd into the RAS repo
# (same as role_civil.json etc). Locally we can't do that, so we splice
# the same file into the existing jar. `roleconfig` resolves as a single
# classpath dir and RAS walks only that one location, so a mounted
# override dir would SHADOW role_ccd.json (breaking [CREATOR]) — the file
# has to live inside the jar's own roleconfig/ dir, hence this rebuild.
#
# A JDK builder stage does the `jar --update`; the distroless runtime
# image has no shell or jar tool of its own.

# Spring Boot fat-jar resources live under BOOT-INF/classes/ on the
# classpath, so that's where the entry must land.
FROM hmctspublic.azurecr.io/am/role-assignment-service:latest AS ras

FROM eclipse-temurin:21-jdk AS patch
COPY --from=ras /opt/app/am-role-assignment-service.jar /work/app.jar
COPY role_dtsse.json /work/BOOT-INF/classes/roleconfig/role_dtsse.json
WORKDIR /work
RUN jar --update --file app.jar BOOT-INF/classes/roleconfig/role_dtsse.json \
 && jar --list --file app.jar | grep roleconfig/role_dtsse.json

FROM hmctspublic.azurecr.io/am/role-assignment-service:latest
COPY --from=patch /work/app.jar /opt/app/am-role-assignment-service.jar
