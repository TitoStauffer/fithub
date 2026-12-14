package com.fithub.okservice.interfaces;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Rotas de admin certas: o papel na classe vale para todas, e o método pode repetir o mesmo papel. */
@RestController
@RequestMapping("/admin/workouts")
@PreAuthorize("hasRole('ADMIN')")
public class AdminWorkoutController {

    @GetMapping
    public String count() {
        return "0";
    }

    @PostMapping("/{id}/archive")
    @PreAuthorize("hasRole('ADMIN')")
    public String archive() {
        return "ok";
    }
}
